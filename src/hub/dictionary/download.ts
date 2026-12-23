/**
 * The download of the dictionary packs, on the hub, when a person asks for it: never on its own.
 *
 * Two steps, each asked by a person. `offer` reads the release's `manifest.json` and says how many bytes
 * the packs of the pair are (a pack already on the hub with the stamped checksum counts for nothing: it
 * is not downloaded again). `download` fetches the licence text and each missing pack into
 * `<file>.part` beside the packs, counting the bytes against the manifest's size and hashing them; only
 * when every file is the one the manifest stamps are they renamed into place, with the licence and the
 * manifest, and the packs opened again (`install`). Until that rename nothing the hub reads has changed:
 * a failure, a cancel or a restart leaves the packs that were there, and no partial file (`sweepParts`
 * removes what a killed process left).
 *
 * One job per pair of languages, whichever way the pair is written (`it-en` and `en-it` are the same two
 * files): a second request while one runs is answered with the running state. Every address is https, and
 * a redirect is followed only to https (`permits`).
 */
import { createHash } from 'node:crypto'
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { open, statfs } from 'node:fs/promises'
import { join } from 'node:path'
import { splitPair, type Language } from '../../shared/content/common.js'
import type { PackAction, PackFailure, PackJob, PackStatus } from '../../shared/dictionary/download.js'
import { LICENCE_FILE, MANIFEST_FILE, PackManifestSchema, type PackManifest, type PackStamp } from '../../shared/dictionary/manifest.js'
import type { InstallLog } from './install.js'
import { packMatches } from './pack.js'

export const PART_SUFFIX = '.part'
const MAX_REDIRECTS = 5
const MAX_MANIFEST_BYTES = 64 * 1024
const MAX_LICENCE_BYTES = 256 * 1024
/** Room left on the disk after the download: the hub's own files keep growing. */
const SPACE_MARGIN_BYTES = 16 * 1024 * 1024
const STALL_MS = 60_000

export interface PackDownloadsDeps {
  /** The folder of the packs and their manifest. */
  readonly dir: string
  /** The address of the release: `<baseUrl>/manifest.json`. */
  readonly baseUrl: string
  readonly log: InstallLog
  /** Whether the pack of a direction answers now. */
  readonly ready: (head: Language, target: Language) => boolean
  /** Puts verified files in place: closes the open packs, runs `swap`, opens the packs again. */
  readonly install: (swap: () => void) => Promise<void>
  /** The addresses that may be asked; https only unless a spec says otherwise. */
  readonly permits?: (url: URL) => boolean
  /** The bytes free where the packs are, or null when that cannot be known (then the download is tried). */
  readonly freeBytes?: (dir: string) => Promise<number | null>
  /** How long a connection may send nothing before it is given up. */
  readonly stallMs?: number
}

export interface PackDownloads {
  status(pair: string): PackStatus
  /** What a person asked; the answer is the state after it. Null for something that is no pair. */
  ask(pair: string, action: PackAction): PackStatus
  /** Resolves when no job is at work: what a spec waits for. */
  idle(): Promise<void>
  /** Gives up every job and removes its partial files. */
  stop(): Promise<void>
}

class Failure extends Error {
  constructor(readonly reason: PackFailure, detail: string) {
    super(detail)
  }
}
class Cancelled extends Error {}

const said = (error: unknown): string => (error instanceof Error ? error.message : String(error))
const httpsOnly = (url: URL): boolean => url.protocol === 'https:'
const codeOf = (error: unknown): string | null => (typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string' ? error.code : null)

async function freeBytesOf(dir: string): Promise<number | null> {
  try {
    const stats = await statfs(dir)
    return stats.bavail * stats.bsize
  } catch {
    return null
  }
}

/** Removes the partial files a download left in the folder (a process killed half-way). */
export function sweepParts(dir: string, log: InstallLog): void {
  let names: readonly string[]
  try {
    names = readdirSync(dir)
  } catch {
    return
  }
  for (const name of names.filter((n) => n.endsWith(PART_SUFFIX))) {
    rmSync(join(dir, name), { force: true })
    log.info(`a partial dictionary download (${name}) was left behind and is removed`)
  }
}

interface Offer {
  readonly manifest: PackManifest
  /** The packs of the pair in the release, and those of them the hub does not hold. */
  readonly stamps: readonly PackStamp[]
  readonly missing: readonly PackStamp[]
}

interface Job {
  state: PackJob
  offer: Offer | null
  abort: AbortController | null
  task: Promise<void> | null
  /** The files are being renamed into place: no cancel reaches this. */
  installing: boolean
}

export function createPackDownloads(deps: PackDownloadsDeps): PackDownloads {
  const permits = deps.permits ?? httpsOnly
  const freeBytes = deps.freeBytes ?? freeBytesOf
  const stallMs = deps.stallMs ?? STALL_MS
  const jobs = new Map<string, Job>()
  sweepParts(deps.dir, deps.log)

  const jobOf = (key: string): Job => {
    const known = jobs.get(key)
    if (known !== undefined) return known
    const made: Job = { state: { kind: 'idle' }, offer: null, abort: null, task: null, installing: false }
    jobs.set(key, made)
    return made
  }
  const partOf = (file: string): string => join(deps.dir, `${file}${PART_SUFFIX}`)

  /** A GET that follows redirects itself, so each address is checked before it is asked. */
  async function get(address: string, signal: AbortSignal): Promise<Response> {
    let url = new URL(address)
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      if (!permits(url)) throw new Failure('insecure', `${url.protocol}//${url.host} is not an https address`)
      let response: Response
      try {
        response = await fetch(url, { redirect: 'manual', signal })
      } catch (error) {
        if (signal.aborted) throw new Cancelled()
        throw new Failure('network', said(error))
      }
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location')
        await response.body?.cancel().catch(() => undefined)
        if (location === null) throw new Failure('network', `a redirect (${response.status}) with no address`)
        url = new URL(location, url)
        continue
      }
      if (response.status === 404) {
        await response.body?.cancel().catch(() => undefined)
        throw new Failure('not-published', `${url.pathname} is not published`)
      }
      if (response.status !== 200) {
        await response.body?.cancel().catch(() => undefined)
        throw new Failure('network', `the release answered ${response.status}`)
      }
      return response
    }
    throw new Failure('network', 'too many redirects')
  }

  /** The body, chunk by chunk, given up when nothing arrives for `stallMs`. */
  async function* chunksOf(response: Response, signal: AbortSignal): AsyncGenerator<Uint8Array> {
    const reader = response.body?.getReader()
    if (reader === undefined) return
    try {
      for (;;) {
        let timer: ReturnType<typeof setTimeout> | undefined
        const stalled = new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => reject(new Failure('network', `nothing arrived for ${stallMs} ms`)), stallMs)
        })
        let read: Awaited<ReturnType<typeof reader.read>>
        try {
          read = await Promise.race([reader.read(), stalled])
        } catch (error) {
          if (signal.aborted) throw new Cancelled()
          throw error instanceof Failure ? error : new Failure('network', said(error))
        } finally {
          clearTimeout(timer)
        }
        if (read.done) return
        yield read.value
      }
    } finally {
      await reader.cancel().catch(() => undefined)
    }
  }

  async function textOf(file: string, limit: number, over: PackFailure, signal: AbortSignal): Promise<string> {
    const response = await get(`${deps.baseUrl}/${file}`, signal)
    const parts: Uint8Array[] = []
    let received = 0
    for await (const chunk of chunksOf(response, signal)) {
      received += chunk.length
      if (received > limit) throw new Failure(over, `${file} is larger than ${limit} bytes`)
      parts.push(chunk)
    }
    return Buffer.concat(parts).toString('utf8')
  }

  /** One pack into its partial file: never more bytes than the manifest stamps, and the checksum it stamps. */
  async function fetchPack(stamp: PackStamp, signal: AbortSignal, onBytes: (count: number) => void): Promise<void> {
    const response = await get(`${deps.baseUrl}/${stamp.file}`, signal)
    const hash = createHash('sha256')
    let received = 0
    let file: Awaited<ReturnType<typeof open>>
    try {
      file = await open(partOf(stamp.file), 'w')
    } catch (error) {
      throw new Failure(codeOf(error) === 'ENOSPC' ? 'no-space' : 'disk', said(error))
    }
    try {
      for await (const chunk of chunksOf(response, signal)) {
        received += chunk.length
        if (received > stamp.bytes) throw new Failure('too-large', `${stamp.file} is longer than the ${stamp.bytes} bytes the manifest stamps`)
        hash.update(chunk)
        try {
          await file.write(chunk)
        } catch (error) {
          throw new Failure(codeOf(error) === 'ENOSPC' ? 'no-space' : 'disk', said(error))
        }
        onBytes(chunk.length)
      }
      if (received < stamp.bytes) throw new Failure('truncated', `${stamp.file} ended after ${received} of ${stamp.bytes} bytes`)
      if (hash.digest('hex') !== stamp.sha256) throw new Failure('checksum', `${stamp.file} is not the file the manifest stamps`)
      await file.sync()
    } finally {
      await file.close()
    }
  }

  /** The manifest the folder holds after the packs of a pair are replaced: the release's header, the other packs as they were. */
  function mergedManifest(offer: Offer): PackManifest {
    let others: readonly PackStamp[] = []
    try {
      const local = PackManifestSchema.safeParse(JSON.parse(readFileSync(join(deps.dir, MANIFEST_FILE), 'utf8')))
      if (local.success) others = local.data.packs.filter((pack) => !offer.stamps.some((stamp) => stamp.file === pack.file))
    } catch {
      // No manifest, or one that cannot be read: the folder starts again from the packs of this download.
    }
    return { ...offer.manifest, packs: [...others, ...offer.stamps] }
  }

  const replace = (file: string, text: string): void => {
    writeFileSync(partOf(file), text)
    renameSync(partOf(file), join(deps.dir, file))
  }

  async function look(key: string, job: Job, signal: AbortSignal): Promise<void> {
    const [a, b] = key.split('-')
    const text = await textOf(MANIFEST_FILE, MAX_MANIFEST_BYTES, 'manifest', signal)
    let manifest: PackManifest
    try {
      manifest = PackManifestSchema.parse(JSON.parse(text))
    } catch (error) {
      throw new Failure('manifest', said(error).split('\n')[0] ?? 'unreadable')
    }
    const stamps = manifest.packs.filter((pack) => (pack.head === a && pack.target === b) || (pack.head === b && pack.target === a))
    if (stamps.length === 0) throw new Failure('not-offered', `the release has no pack for ${key}`)
    const missing: PackStamp[] = []
    for (const stamp of stamps) if (!(await packMatches(join(deps.dir, stamp.file), stamp))) missing.push(stamp)
    if (signal.aborted) throw new Cancelled()
    job.offer = { manifest, stamps, missing }
    job.state = missing.length === 0 && stamps.every((stamp) => deps.ready(stamp.head, stamp.target)) ? { kind: 'idle' } : { kind: 'offered', bytes: missing.reduce((sum, stamp) => sum + stamp.bytes, 0) }
  }

  async function download(key: string, job: Job, offer: Offer, signal: AbortSignal): Promise<void> {
    const bytes = offer.missing.reduce((sum, stamp) => sum + stamp.bytes, 0)
    let received = 0
    mkdirSync(deps.dir, { recursive: true })
    const free = bytes === 0 ? null : await freeBytes(deps.dir)
    if (free !== null && free < bytes + SPACE_MARGIN_BYTES) throw new Failure('no-space', `${bytes} bytes are needed and ${free} are free`)
    const licence = await textOf(LICENCE_FILE, MAX_LICENCE_BYTES, 'too-large', signal)
    for (const stamp of offer.missing) {
      await fetchPack(stamp, signal, (count) => {
        received += count
        job.state = { kind: 'running', received, bytes }
      })
    }
    if (signal.aborted) throw new Cancelled()
    job.installing = true
    await deps.install(() => {
      for (const stamp of offer.missing) renameSync(partOf(stamp.file), join(deps.dir, stamp.file))
      replace(LICENCE_FILE, licence)
      replace(MANIFEST_FILE, JSON.stringify(mergedManifest(offer), null, 2))
    })
    if (!offer.stamps.every((stamp) => deps.ready(stamp.head, stamp.target))) throw new Failure('unreadable', 'the packs are in place and the hub cannot open them')
    deps.log.info(`the dictionary packs of ${key} are installed (${offer.stamps.map((stamp) => stamp.file).join(', ')}; ${bytes} bytes downloaded)`)
  }

  /** Runs a step of a job; whatever happens, no partial file of the pair is left. */
  function start(key: string, job: Job, step: 'offer' | 'download', run: (signal: AbortSignal) => Promise<void>, onCancel: PackJob): void {
    const abort = new AbortController()
    job.abort = abort
    job.installing = false
    job.task = run(abort.signal)
      .then(() => {
        if (step === 'download') {
          job.state = { kind: 'idle' }
          job.offer = null
        }
      })
      .catch((error: unknown) => {
        if (error instanceof Cancelled) {
          job.state = onCancel
          return
        }
        const reason: PackFailure = error instanceof Failure ? error.reason : 'disk'
        job.state = { kind: 'failed', step, reason }
        deps.log.warn(`the dictionary packs of ${key} were not ${step === 'offer' ? 'looked up' : 'downloaded'} (${reason}): ${said(error)}`)
      })
      .finally(() => {
        for (const stamp of job.offer?.stamps ?? []) rmSync(partOf(stamp.file), { force: true })
        for (const file of [LICENCE_FILE, MANIFEST_FILE]) if (step === 'download') rmSync(partOf(file), { force: true })
        job.abort = null
        job.task = null
        job.installing = false
      })
  }

  const keyOf = (pair: string): { readonly key: string; readonly a: Language; readonly b: Language } | null => {
    const parts = splitPair(pair)
    if (parts === null || parts.from === parts.to) return null
    const [a, b] = parts.from < parts.to ? [parts.from, parts.to] : [parts.to, parts.from]
    return { key: `${a}-${b}`, a, b }
  }

  const status = (pair: string): PackStatus => {
    const found = keyOf(pair)
    if (found === null) return { pair, installed: false, job: { kind: 'idle' } }
    return { pair, installed: deps.ready(found.a, found.b) && deps.ready(found.b, found.a), job: jobs.get(found.key)?.state ?? { kind: 'idle' } }
  }

  return {
    status,
    ask: (pair, action) => {
      const found = keyOf(pair)
      if (found === null) return status(pair)
      const job = jobOf(found.key)
      const busy = job.task !== null
      if (action === 'offer' && !busy) {
        job.state = { kind: 'looking' }
        job.offer = null
        start(found.key, job, 'offer', (signal) => look(found.key, job, signal), { kind: 'idle' })
      } else if (action === 'download' && !busy && job.offer !== null && (job.state.kind === 'offered' || (job.state.kind === 'failed' && job.state.step === 'download'))) {
        const offer = job.offer
        const again: PackJob = { kind: 'offered', bytes: offer.missing.reduce((sum, stamp) => sum + stamp.bytes, 0) }
        job.state = { kind: 'running', received: 0, bytes: again.bytes }
        start(found.key, job, 'download', (signal) => download(found.key, job, offer, signal), again)
      } else if (action === 'cancel') {
        if (busy) {
          if (!job.installing) job.abort?.abort()
        } else {
          job.state = { kind: 'idle' }
          job.offer = null
        }
      }
      return status(pair)
    },
    idle: async () => {
      for (;;) {
        const tasks = [...jobs.values()].flatMap((job) => (job.task === null ? [] : [job.task]))
        if (tasks.length === 0) return
        await Promise.all(tasks)
      }
    },
    stop: async () => {
      const tasks = [...jobs.values()].flatMap((job) => (job.task === null ? [] : [job.task]))
      for (const job of jobs.values()) if (!job.installing) job.abort?.abort()
      await Promise.all(tasks)
    },
  }
}
