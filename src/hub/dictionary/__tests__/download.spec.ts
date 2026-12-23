import { copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { LICENCE_FILE, MANIFEST_FILE, PACK_RELEASE_URL, PackManifestSchema, type PackManifest, type PackStamp } from '../../../shared/dictionary/manifest.js'
import { PACK_FORMAT } from '../../../shared/dictionary/sources.js'
import { K } from '../../../dictionary-build/__tests__/wikdict-fixture.js'
import { createPackDownloads, PART_SUFFIX, type PackDownloads, type PackDownloadsDeps } from '../download.js'
import { holdInstalledPacks, type PackHolder } from '../install.js'
import { packDir, stampOf } from './fixture.js'

type Handler = (req: IncomingMessage, res: ServerResponse) => void

/** A release as GitHub serves one: the files of a folder by name, each replaceable by a handler of the spec. */
interface Release {
  readonly url: string
  readonly dir: string
  readonly manifest: PackManifest
  readonly stamp: (file: string) => PackStamp
  /** How many times each file was asked. */
  readonly asked: Map<string, number>
  readonly handlers: Map<string, Handler>
}

const servers: Server[] = []
const holders: PackHolder[] = []
const running: PackDownloads[] = []
afterEach(async () => {
  for (const downloads of running.splice(0)) await downloads.stop()
  for (const holder of holders.splice(0)) holder.close()
  for (const server of servers.splice(0)) {
    server.closeAllConnections()
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
})

const blank = (file: string, head: 'de' | 'it', target: 'de' | 'it'): PackStamp => ({ file, head, target, bytes: 1, sha256: '0'.repeat(64), entries: 1, forms: 0 })

async function release(): Promise<Release> {
  const dir = packDir()
  const packs = [stampOf(join(dir, 'de-it.sqlite'), blank('de-it.sqlite', 'de', 'it')), stampOf(join(dir, 'it-de.sqlite'), blank('it-de.sqlite', 'it', 'de'))]
  const manifest: PackManifest = { format: PACK_FORMAT, source: 'wikdict', sourceDate: '2026-11-25', licence: 'CC BY-SA 4.0', packs }
  writeFileSync(join(dir, MANIFEST_FILE), JSON.stringify(manifest))
  writeFileSync(join(dir, LICENCE_FILE), 'the licence text')
  const asked = new Map<string, number>()
  const handlers = new Map<string, Handler>()
  const server = createServer((req, res) => {
    const file = (req.url ?? '/').replace(/^\/release\//, '')
    asked.set(file, (asked.get(file) ?? 0) + 1)
    const special = handlers.get(file)
    if (special !== undefined) return special(req, res)
    if (!existsSync(join(dir, file))) return void res.writeHead(404).end()
    const bytes = readFileSync(join(dir, file))
    res.writeHead(200, { 'content-length': bytes.length }).end(bytes)
  })
  servers.push(server)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (address === null || typeof address === 'string') throw new Error('no port')
  const stamp = (file: string): PackStamp => {
    const found = packs.find((pack) => pack.file === file)
    if (found === undefined) throw new Error(`the release has no ${file}`)
    return found
  }
  return { url: `http://127.0.0.1:${address.port}/release`, dir, manifest, stamp, asked, handlers }
}

interface Hub {
  readonly dir: string
  readonly packs: PackHolder
  readonly downloads: PackDownloads
  readonly lines: string[]
}

const loopback = (url: URL): boolean => url.hostname === '127.0.0.1'

/** A hub on a data folder: the packs it holds and the downloads, wired as the addon wires them. */
async function hub(from: Release, over: Partial<PackDownloadsDeps> = {}, dir = mkdtempSync(join(tmpdir(), 'dict-hub-'))): Promise<Hub> {
  const lines: string[] = []
  const log = { info: (m: string) => void lines.push(`info ${m}`), warn: (m: string) => void lines.push(`warn ${m}`) }
  const packs = await holdInstalledPacks(dir, log)
  holders.push(packs)
  const downloads = createPackDownloads({ dir, baseUrl: from.url, log, ready: (head, target) => packs.state(head, target) === 'ready', install: packs.reload, permits: loopback, ...over })
  running.push(downloads)
  return { dir, packs, downloads, lines }
}

/** A hub that already holds the German pack, installed by hand with its manifest. */
function withGerman(from: Release): string {
  const dir = mkdtempSync(join(tmpdir(), 'dict-hub-'))
  copyFileSync(join(from.dir, 'de-it.sqlite'), join(dir, 'de-it.sqlite'))
  writeFileSync(join(dir, MANIFEST_FILE), JSON.stringify({ ...from.manifest, packs: [from.stamp('de-it.sqlite')] }))
  return dir
}

const parts = (dir: string): readonly string[] => readdirSync(dir).filter((name) => name.endsWith(PART_SUFFIX))
const packAsks = (from: Release): number => (from.asked.get('de-it.sqlite') ?? 0) + (from.asked.get('it-de.sqlite') ?? 0)
const total = (from: Release): number => from.manifest.packs.reduce((sum, pack) => sum + pack.bytes, 0)

async function until(holds: () => boolean): Promise<void> {
  for (let tries = 0; tries < 400; tries += 1) {
    if (holds()) return
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
  throw new Error('what the spec waits for did not happen')
}

/** Offers and downloads, to the end. */
async function fetchAll(at: Hub, pair = 'it-de'): Promise<void> {
  at.downloads.ask(pair, 'offer')
  await at.downloads.idle()
  at.downloads.ask(pair, 'download')
  await at.downloads.idle()
}

/** Serves a pack with other bytes than its own, with no announced length. */
const serve = (bytes: Buffer): Handler => (_req, res) => {
  res.writeHead(200)
  res.end(bytes)
}

/** Serves the first half of a pack and then waits for the spec. */
function halfThenWait(from: Release, file: string): { readonly finish: () => void } {
  const bytes = readFileSync(join(from.dir, file))
  let finish = (): void => undefined
  from.handlers.set(file, (_req, res) => {
    res.writeHead(200, { 'content-length': bytes.length })
    res.write(bytes.subarray(0, bytes.length / 2))
    finish = () => res.end(bytes.subarray(bytes.length / 2))
  })
  return { finish: () => finish() }
}

describe('the download of the dictionary packs', () => {
  it('asks nothing of the release until a person asks', async () => {
    const from = await release()
    const at = await hub(from)
    expect(at.downloads.status('it-de')).toEqual({ pair: 'it-de', installed: false, job: { kind: 'idle' } })
    await at.downloads.idle()
    expect([...from.asked.keys()]).toEqual([])
  })

  it('says the size first, and downloads, checks and opens the packs of the pair only when told to', async () => {
    const from = await release()
    const at = await hub(from)
    expect(at.downloads.ask('it-de', 'offer').job).toEqual({ kind: 'looking' })
    await at.downloads.idle()
    expect(at.downloads.status('it-de')).toEqual({ pair: 'it-de', installed: false, job: { kind: 'offered', bytes: total(from) } })
    expect([...from.asked.keys()]).toEqual([MANIFEST_FILE])
    expect(at.downloads.ask('it-de', 'download').job).toEqual({ kind: 'running', received: 0, bytes: total(from) })
    await at.downloads.idle()
    expect(at.downloads.status('it-de')).toEqual({ pair: 'it-de', installed: true, job: { kind: 'idle' } })
    expect(at.packs.get('de', 'it')?.byKey(K.fahrt)?.head).toBe('Fahrt')
    expect(at.packs.get('it', 'de')).not.toBeNull()
    expect(at.packs.sources().packs.map((pack) => `${pack.head}-${pack.target}`).sort()).toEqual(['de-it', 'it-de'])
    expect(PackManifestSchema.parse(JSON.parse(readFileSync(join(at.dir, MANIFEST_FILE), 'utf8')))).toEqual(from.manifest)
    expect(readFileSync(join(at.dir, LICENCE_FILE), 'utf8')).toBe('the licence text')
    expect(parts(at.dir)).toEqual([])
  })

  it('does not download again a pack that is on the hub with the stamped checksum, and keeps the packs of other pairs in the manifest', async () => {
    const from = await release()
    const dir = withGerman(from)
    const other: PackStamp = { ...blank('en-it.sqlite', 'de', 'it'), head: 'en', target: 'it' }
    writeFileSync(join(dir, MANIFEST_FILE), JSON.stringify({ ...from.manifest, packs: [from.stamp('de-it.sqlite'), other] }))
    const at = await hub(from, {}, dir)
    at.downloads.ask('it-de', 'offer')
    await at.downloads.idle()
    expect(at.downloads.status('it-de').job).toEqual({ kind: 'offered', bytes: from.stamp('it-de.sqlite').bytes })
    at.downloads.ask('it-de', 'download')
    await at.downloads.idle()
    expect(from.asked.get('de-it.sqlite')).toBeUndefined()
    expect(from.asked.get('it-de.sqlite')).toBe(1)
    expect(at.downloads.status('it-de').installed).toBe(true)
    expect(PackManifestSchema.parse(JSON.parse(readFileSync(join(dir, MANIFEST_FILE), 'utf8'))).packs.map((pack) => pack.file).sort()).toEqual(['de-it.sqlite', 'en-it.sqlite', 'it-de.sqlite'])
    // With both packs in place a later look offers nothing.
    at.downloads.ask('it-de', 'offer')
    await at.downloads.idle()
    expect(at.downloads.status('it-de')).toEqual({ pair: 'it-de', installed: true, job: { kind: 'idle' } })
    expect(packAsks(from)).toBe(1)
  })

  it.each([
    ['a file with another checksum', (from: Release) => serve(Buffer.alloc(from.stamp('it-de.sqlite').bytes, 7)), 'checksum'],
    ['a body that ends early', (from: Release) => serve(readFileSync(join(from.dir, 'it-de.sqlite')).subarray(0, 1000)), 'truncated'],
    ['a body longer than the manifest stamps', (from: Release) => serve(Buffer.concat([readFileSync(join(from.dir, 'it-de.sqlite')), Buffer.alloc(1)])), 'too-large'],
    ['a connection that breaks half-way', (from: Release): Handler => (_req, res) => {
      res.writeHead(200, { 'content-length': from.stamp('it-de.sqlite').bytes })
      res.write(Buffer.alloc(1000), () => res.destroy())
    }, 'network'],
  ] as const)('refuses %s, and leaves the pack that was there and no partial file', async (_name, handler, reason) => {
    const from = await release()
    const at = await hub(from, {}, withGerman(from))
    from.handlers.set('it-de.sqlite', handler(from))
    await fetchAll(at)
    expect(at.downloads.status('it-de')).toEqual({ pair: 'it-de', installed: false, job: { kind: 'failed', step: 'download', reason } })
    expect(readdirSync(at.dir).sort()).toEqual(['de-it.sqlite', MANIFEST_FILE])
    expect(at.packs.get('de', 'it')?.byKey(K.fahrt)?.head).toBe('Fahrt')
    expect(at.lines.filter((line) => line.startsWith('warn'))).toEqual([expect.stringContaining(`(${reason})`)])
    // Asked again once the release serves the right file, it ends well.
    from.handlers.clear()
    at.downloads.ask('it-de', 'download')
    await at.downloads.idle()
    expect(at.downloads.status('it-de')).toEqual({ pair: 'it-de', installed: true, job: { kind: 'idle' } })
  })

  it('runs one download per pair: a second request while it runs is answered with the running state', async () => {
    const from = await release()
    const at = await hub(from)
    const held = halfThenWait(from, 'de-it.sqlite')
    at.downloads.ask('it-de', 'offer')
    await at.downloads.idle()
    at.downloads.ask('it-de', 'download')
    await until(() => { const job = at.downloads.status('it-de').job; return job.kind === 'running' && job.received > 0 })
    expect(at.downloads.ask('it-de', 'download').job.kind).toBe('running')
    expect(at.downloads.ask('de-it', 'download').job.kind).toBe('running')
    expect(at.downloads.ask('de-it', 'offer').job.kind).toBe('running')
    expect(parts(at.dir)).toEqual([`de-it.sqlite${PART_SUFFIX}`])
    held.finish()
    await at.downloads.idle()
    expect(at.downloads.status('de-it')).toEqual({ pair: 'de-it', installed: true, job: { kind: 'idle' } })
    expect(from.asked.get(MANIFEST_FILE)).toBe(1)
    expect(from.asked.get('de-it.sqlite')).toBe(1)
    expect(from.asked.get('it-de.sqlite')).toBe(1)
  })

  it('stops when the person cancels: the offer is back, nothing partial stays, and the pack that was there still answers', async () => {
    const from = await release()
    const at = await hub(from, {}, withGerman(from))
    halfThenWait(from, 'it-de.sqlite')
    at.downloads.ask('it-de', 'offer')
    await at.downloads.idle()
    at.downloads.ask('it-de', 'download')
    await until(() => { const job = at.downloads.status('it-de').job; return job.kind === 'running' && job.received > 0 })
    at.downloads.ask('it-de', 'cancel')
    await at.downloads.idle()
    expect(at.downloads.status('it-de')).toEqual({ pair: 'it-de', installed: false, job: { kind: 'offered', bytes: from.stamp('it-de.sqlite').bytes } })
    expect(readdirSync(at.dir).sort()).toEqual(['de-it.sqlite', MANIFEST_FILE])
    expect(at.packs.get('de', 'it')?.byKey(K.fahrt)?.head).toBe('Fahrt')
    expect(at.lines.filter((line) => line.startsWith('warn'))).toEqual([])
    expect(at.downloads.ask('it-de', 'cancel').job).toEqual({ kind: 'idle' })
  })

  it('survives a restart half-way: the partial file is removed, the pack that was there opens, and a new download ends well', async () => {
    const from = await release()
    const dir = withGerman(from)
    const first = await hub(from, {}, dir)
    halfThenWait(from, 'it-de.sqlite')
    await fetchAllUntilHalf(first)
    expect(parts(dir)).toEqual([`it-de.sqlite${PART_SUFFIX}`])
    // The process is killed: nothing of it runs any more, and its partial file stays on the disk.
    const left = readFileSync(join(dir, `it-de.sqlite${PART_SUFFIX}`))
    await first.downloads.stop()
    first.packs.close()
    writeFileSync(join(dir, `it-de.sqlite${PART_SUFFIX}`), left)

    from.handlers.clear()
    const second = await hub(from, {}, dir)
    expect(parts(dir)).toEqual([])
    expect(second.lines).toContainEqual(expect.stringContaining('partial dictionary download'))
    expect(second.packs.get('de', 'it')?.byKey(K.fahrt)?.head).toBe('Fahrt')
    expect(second.downloads.status('it-de')).toEqual({ pair: 'it-de', installed: false, job: { kind: 'idle' } })
    await fetchAll(second)
    expect(second.downloads.status('it-de')).toEqual({ pair: 'it-de', installed: true, job: { kind: 'idle' } })
  })

  it('says the disk is full before it downloads anything, and tries when the free space is not known', async () => {
    const from = await release()
    const at = await hub(from, { freeBytes: async () => 1000 })
    await fetchAll(at)
    expect(at.downloads.status('it-de').job).toEqual({ kind: 'failed', step: 'download', reason: 'no-space' })
    expect(packAsks(from)).toBe(0)
    const unknown = await hub(from, { freeBytes: async () => null })
    await fetchAll(unknown)
    expect(unknown.downloads.status('it-de').installed).toBe(true)
  })

  it('asks only https addresses: the address of the release, and every redirect', async () => {
    const from = await release()
    const strict = await hub(from, { permits: undefined })
    strict.downloads.ask('it-de', 'offer')
    await strict.downloads.idle()
    expect(strict.downloads.status('it-de').job).toEqual({ kind: 'failed', step: 'offer', reason: 'insecure' })
    expect([...from.asked.keys()]).toEqual([])
    expect(new URL(PACK_RELEASE_URL).protocol).toBe('https:')

    // A redirect to an address that is allowed is followed; one to an address that is not is refused.
    const at = await hub(from)
    from.handlers.set(MANIFEST_FILE, (_req, res) => void res.writeHead(302, { location: `${from.url}/moved.json` }).end())
    from.handlers.set('moved.json', (_req, res) => void res.writeHead(200).end(JSON.stringify(from.manifest)))
    from.handlers.set('it-de.sqlite', (_req, res) => void res.writeHead(302, { location: from.url.replace('127.0.0.1', 'localhost') + '/it-de.sqlite' }).end())
    await fetchAll(at)
    expect(from.asked.get('moved.json')).toBe(1)
    expect(at.downloads.status('it-de').job).toEqual({ kind: 'failed', step: 'download', reason: 'insecure' })
    expect(from.asked.get('it-de.sqlite')).toBe(1)
    expect(parts(at.dir)).toEqual([])
  })

  it.each([
    ['a release that is not published', (from: Release) => from.handlers.set(MANIFEST_FILE, (_req, res) => void res.writeHead(404).end()), 'not-published'],
    ['a release that answers an error', (from: Release) => from.handlers.set(MANIFEST_FILE, (_req, res) => void res.writeHead(503).end()), 'network'],
    ['a manifest that cannot be read', (from: Release) => from.handlers.set(MANIFEST_FILE, (_req, res) => void res.writeHead(200).end('{"format":1}')), 'manifest'],
    ['a manifest larger than a manifest is', (from: Release) => from.handlers.set(MANIFEST_FILE, (_req, res) => void res.writeHead(200).end(Buffer.alloc(70 * 1024, 32))), 'manifest'],
    ['a release with no pack for the pair', (from: Release) => from.handlers.set(MANIFEST_FILE, (_req, res) => void res.writeHead(200).end(JSON.stringify({ ...from.manifest, packs: [] }))), 'not-offered'],
  ] as const)('names %s, and a download asked after it does nothing', async (_name, set, reason) => {
    const from = await release()
    const at = await hub(from)
    set(from)
    await fetchAll(at)
    expect(at.downloads.status('it-de')).toEqual({ pair: 'it-de', installed: false, job: { kind: 'failed', step: 'offer', reason } })
    expect(packAsks(from)).toBe(0)
    expect(readdirSync(at.dir)).toEqual([])
  })

  it('keeps a hub with no way out working with a pack placed by hand', async () => {
    const from = await release()
    const dir = withGerman(from)
    const at = await hub(from, { baseUrl: 'http://127.0.0.1:9/release' }, dir)
    at.downloads.ask('it-de', 'offer')
    await at.downloads.idle()
    expect(at.downloads.status('it-de').job).toEqual({ kind: 'failed', step: 'offer', reason: 'network' })
    expect(at.packs.get('de', 'it')?.byKey(K.fahrt)?.head).toBe('Fahrt')
  })
})

async function fetchAllUntilHalf(at: Hub): Promise<void> {
  at.downloads.ask('it-de', 'offer')
  await at.downloads.idle()
  at.downloads.ask('it-de', 'download')
  await until(() => {
    const job = at.downloads.status('it-de').job
    return job.kind === 'running' && job.received > 0
  })
}
