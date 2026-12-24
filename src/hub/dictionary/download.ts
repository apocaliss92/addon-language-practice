/**
 * The download of the dictionary packs, on the hub, when a person asks for it: never on its own.
 *
 * What there is to download is written in the addon (`pinned.ts`): nothing about it is read from the
 * network. Two steps, each asked by a person. `offer` looks at the files the hub holds and says how many
 * bytes of the pinned packs of the pair are missing (a pack that is already the pinned one counts for
 * nothing; an installed pack that is another one is an update, and answers until the new one is in).
 * `download` fetches each missing pack into `<file>.part` beside the packs, never past the pinned size and
 * hashing it on the way; only a file with the pinned SHA-256 is put in place (`InstalledPacks.install`).
 * Until then nothing the hub reads has changed: a failure, a cancel or a restart leaves the packs that were
 * there, and no partial file (`sweepParts` removes what a killed process left).
 *
 * One job per pair of languages, whichever way the pair is written (`it-en` and `en-it` are the same two
 * files): a second request while one runs is answered with the running state. A job that failed is over:
 * `offer` starts afresh from the files the hub holds then, `cancel` puts the failure away.
 */
import { createHash } from 'node:crypto'
import { mkdirSync, readdirSync, rmSync } from 'node:fs'
import { open, statfs } from 'node:fs/promises'
import { join } from 'node:path'
import { splitPair, type Language } from '../../shared/content/common.js'
import type { PackAction, PackFailure, PackJob, PackProgress } from '../../shared/dictionary/download.js'
import type { PackStamp, PinnedPacks } from '../../shared/dictionary/manifest.js'
import { Cancelled, createPackFetcher, Failure, releaseOnly, type Refusal, said } from './fetch.js'
import { PART_SUFFIX } from './folder.js'
import type { InstalledPacks, InstallLog, PackPlacement } from './install.js'
import { packMatches } from './pack.js'

/** Room left on the disk after the download: the hub's own files keep growing. */
const SPACE_MARGIN_BYTES = 16 * 1024 * 1024
const STALL_MS = 60_000

export interface PackDownloadsDeps {
  /** The folder of the packs and their manifest. */
  readonly dir: string
  /** Where the pinned packs are published: `<baseUrl>/<file name>`. */
  readonly baseUrl: string
  /** The packs to download, and nothing else. */
  readonly pinned: PinnedPacks
  readonly log: InstallLog
  /** The packs the hub holds: which answer now, and the way to put files in place and to delete them. */
  readonly packs: Pick<InstalledPacks, 'stamp' | 'install' | 'remove'>
  /** The addresses that may be asked; https only unless a spec says otherwise. */
  readonly permits?: (url: URL) => Refusal | null
  /** The bytes free where the packs are, or null when that cannot be known (then the download is tried). */
  readonly freeBytes?: (dir: string) => Promise<number | null>
  /** How long the place of the packs may send nothing, headers or bytes, before it is given up. */
  readonly stallMs?: number
}

export interface PackDownloads {
  status(pair: string): PackProgress
  /** What a person asked; the answer is the state after it. */
  ask(pair: string, action: PackAction): PackProgress
  /** Resolves when no job is at work: what a spec waits for. */
  idle(): Promise<void>
  /** Gives up every job and removes its partial files. */
  stop(): Promise<void>
}

const codeOf = (error: unknown): string | null => (typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string' ? error.code : null)
const onDisk = (error: unknown): Failure => new Failure(codeOf(error) === 'ENOSPC' ? 'no-space' : 'disk', said(error))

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
  /** The pinned packs of the pair. */
  readonly stamps: readonly PackStamp[]
  /** Those of them to download. */
  readonly missing: readonly PackStamp[]
  /** Those whose pinned file is on the hub and not open. */
  readonly present: readonly PackStamp[]
}

interface Job {
  state: PackJob
  offer: Offer | null
  abort: AbortController | null
  task: Promise<void> | null
  /** The files are being put in place: no cancel reaches this. */
  installing: boolean
}

interface PairKey {
  readonly key: string
  readonly a: Language
  readonly b: Language
}

const bytesOf = (stamps: readonly PackStamp[]): number => stamps.reduce((sum, stamp) => sum + stamp.bytes, 0)

export function createPackDownloads(deps: PackDownloadsDeps): PackDownloads {
  const fetcher = createPackFetcher({ permits: deps.permits ?? releaseOnly(deps.baseUrl), stallMs: deps.stallMs ?? STALL_MS })
  const freeBytes = deps.freeBytes ?? freeBytesOf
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
  const pinnedOf = ({ a, b }: PairKey): readonly PackStamp[] => deps.pinned.packs.filter((pack) => (pack.head === a && pack.target === b) || (pack.head === b && pack.target === a))
  const isHeld = (stamp: PackStamp): boolean => deps.packs.stamp(stamp.head, stamp.target)?.sha256 === stamp.sha256

  /** One pack into its partial file: never more bytes than pinned, and the pinned checksum. */
  async function fetchPack(stamp: PackStamp, signal: AbortSignal, onBytes: (count: number) => void): Promise<void> {
    const response = await fetcher.get(`${deps.baseUrl}/${stamp.file}`, signal)
    const hash = createHash('sha256')
    let received = 0
    let file: Awaited<ReturnType<typeof open>>
    try {
      file = await open(partOf(stamp.file), 'w')
    } catch (error) {
      await response.body?.cancel().catch(() => undefined)
      throw onDisk(error)
    }
    try {
      for await (const chunk of fetcher.chunks(response, signal)) {
        received += chunk.length
        if (received > stamp.bytes) throw new Failure('too-large', `${stamp.file} is longer than the ${stamp.bytes} bytes it is pinned at`)
        hash.update(chunk)
        try {
          await file.write(chunk)
        } catch (error) {
          throw onDisk(error)
        }
        onBytes(chunk.length)
      }
      if (received < stamp.bytes) throw new Failure('truncated', `${stamp.file} ended after ${received} of ${stamp.bytes} bytes`)
      if (hash.digest('hex') !== stamp.sha256) throw new Failure('checksum', `${stamp.file} is not the pinned file`)
      await file.sync()
    } finally {
      await file.close()
    }
  }

  async function look(found: PairKey, job: Job, signal: AbortSignal): Promise<void> {
    const stamps = pinnedOf(found)
    if (stamps.length === 0) throw new Failure('not-offered', `this version of the addon has no pack for ${found.key}`)
    const missing: PackStamp[] = []
    const present: PackStamp[] = []
    for (const stamp of stamps) {
      if (isHeld(stamp)) continue
      // An open pack that is another one is the file in place: only a file nothing has open is read.
      if (deps.packs.stamp(stamp.head, stamp.target) === null && (await packMatches(join(deps.dir, stamp.file), stamp))) present.push(stamp)
      else missing.push(stamp)
    }
    if (signal.aborted) throw new Cancelled()
    job.offer = { stamps, missing, present }
    job.state = missing.length === 0 && present.length === 0 ? { kind: 'idle' } : { kind: 'offered', bytes: bytesOf(missing) }
  }

  async function download(found: PairKey, job: Job, offer: Offer, signal: AbortSignal): Promise<void> {
    const bytes = bytesOf(offer.missing)
    let received = 0
    try {
      mkdirSync(deps.dir, { recursive: true })
    } catch (error) {
      throw onDisk(error)
    }
    const free = bytes === 0 ? null : await freeBytes(deps.dir)
    if (free !== null && free < bytes + SPACE_MARGIN_BYTES) throw new Failure('no-space', `${bytes} bytes are needed and ${free} are free`)
    for (const stamp of offer.missing) {
      await fetchPack(stamp, signal, (count) => {
        received += count
        job.state = { kind: 'running', received, bytes }
      })
    }
    if (signal.aborted) throw new Cancelled()
    job.installing = true
    const placements: readonly PackPlacement[] = [...offer.missing.map((stamp) => ({ stamp, from: partOf(stamp.file) })), ...offer.present.map((stamp) => ({ stamp, from: null }))]
    try {
      await deps.packs.install(placements)
    } catch (error) {
      throw onDisk(error)
    }
    if (!offer.stamps.every(isHeld)) throw new Failure('unreadable', 'the packs are in place and the hub cannot open them')
    deps.log.info(`the dictionary packs of ${found.key} are installed (${offer.stamps.map((stamp) => stamp.file).join(', ')}; ${bytes} bytes downloaded)`)
  }

  /** Runs a step of a job; whatever happens, no partial file of the pair is left. */
  function start(found: PairKey, job: Job, step: 'offer' | 'download', run: (signal: AbortSignal) => Promise<void>, onCancel: PackJob): void {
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
        job.state = { kind: 'failed', reason }
        job.offer = null
        deps.log.warn(`the dictionary packs of ${found.key} were not ${step === 'offer' ? 'looked up' : 'downloaded'} (${reason}): ${said(error)}`)
      })
      .finally(() => {
        for (const stamp of pinnedOf(found)) rmSync(partOf(stamp.file), { force: true })
        job.abort = null
        job.task = null
        job.installing = false
      })
  }

  const keyOf = (pair: string): PairKey | null => {
    const parts = splitPair(pair)
    if (parts === null || parts.from === parts.to) return null
    const [a, b] = parts.from < parts.to ? [parts.from, parts.to] : [parts.to, parts.from]
    return { key: `${a}-${b}`, a, b }
  }

  const status = (pair: string): PackProgress => {
    const found = keyOf(pair)
    if (found === null) return { pair, installed: false, update: false, job: { kind: 'idle' } }
    const held = [deps.packs.stamp(found.a, found.b), deps.packs.stamp(found.b, found.a)]
    const update = pinnedOf(found).some((stamp) => deps.packs.stamp(stamp.head, stamp.target) !== null && !isHeld(stamp))
    return { pair, installed: held.every((stamp) => stamp !== null), update, job: jobs.get(found.key)?.state ?? { kind: 'idle' } }
  }

  /** Deletes the installed packs of the pair; what is left of a request goes with them. */
  const remove = (found: PairKey, job: Job): void => {
    try {
      deps.packs.remove([[found.a, found.b], [found.b, found.a]])
      job.state = { kind: 'idle' }
      deps.log.info(`the dictionary packs of ${found.key} are removed`)
    } catch (error) {
      job.state = { kind: 'failed', reason: onDisk(error).reason }
      deps.log.warn(`the dictionary packs of ${found.key} were not removed: ${said(error)}`)
    }
    job.offer = null
  }

  return {
    status,
    ask: (pair, action) => {
      const found = keyOf(pair)
      if (found === null) return status(pair)
      const job = jobOf(found.key)
      const busy = job.task !== null
      if (action === 'cancel') {
        if (busy) {
          if (!job.installing) job.abort?.abort()
        } else {
          job.state = { kind: 'idle' }
          job.offer = null
        }
      } else if (busy) {
        // One job per pair: the answer is the state of the one at work.
      } else if (action === 'offer') {
        job.state = { kind: 'looking' }
        job.offer = null
        start(found, job, 'offer', (signal) => look(found, job, signal), { kind: 'idle' })
      } else if (action === 'download' && job.offer !== null && job.state.kind === 'offered') {
        const offer = job.offer
        const bytes = bytesOf(offer.missing)
        job.state = { kind: 'running', received: 0, bytes }
        start(found, job, 'download', (signal) => download(found, job, offer, signal), { kind: 'offered', bytes })
      } else if (action === 'remove') {
        remove(found, job)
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
