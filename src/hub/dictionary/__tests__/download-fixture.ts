/** A place that serves pack files, and a hub wired to it as the addon wires one: what the download specs share. */
import { copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MANIFEST_FILE, type PackManifest, type PackStamp, type PinnedPacks } from '../../../shared/dictionary/manifest.js'
import { PACK_FORMAT } from '../../../shared/dictionary/sources.js'
import { createPackDownloads, type PackDownloads, type PackDownloadsDeps } from '../download.js'
import type { Refusal } from '../fetch.js'
import { PART_SUFFIX } from '../folder.js'
import { openInstalledPacks, type InstalledPacks } from '../install.js'
import { packDir, stampOf } from './fixture.js'

export type Handler = (req: IncomingMessage, res: ServerResponse) => void

/** The published files: those of a folder by name, each replaceable by a handler of the spec. */
export interface Release {
  readonly url: string
  readonly dir: string
  /** The list an addon that downloads from here would carry. */
  readonly pinned: PinnedPacks
  readonly stamp: (file: string) => PackStamp
  /** How many times each file was asked. */
  readonly asked: Map<string, number>
  readonly handlers: Map<string, Handler>
}

export interface Hub {
  readonly dir: string
  readonly packs: InstalledPacks
  readonly downloads: PackDownloads
  readonly lines: string[]
}

const servers: Server[] = []
const sets: InstalledPacks[] = []
const running: PackDownloads[] = []

/** Stops what the specs of a file started. */
export async function closeAll(): Promise<void> {
  for (const downloads of running.splice(0)) await downloads.stop()
  for (const set of sets.splice(0)) set.close()
  for (const server of servers.splice(0)) {
    server.closeAllConnections()
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
}

const blank = (head: 'de' | 'it', target: 'de' | 'it'): PackStamp => ({ file: `${head}-${target}.sqlite`, head, target, bytes: 1, sha256: '0'.repeat(64), entries: 1, forms: 0 })
const header = { format: PACK_FORMAT, source: 'wikdict', sourceDate: '2026-11-25', licence: 'CC BY-SA 4.0' } as const

export async function release(): Promise<Release> {
  const dir = packDir()
  const packs = [stampOf(join(dir, 'de-it.sqlite'), blank('de', 'it')), stampOf(join(dir, 'it-de.sqlite'), blank('it', 'de'))]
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
  return { url: `http://127.0.0.1:${address.port}/release`, dir, pinned: { release: 'dictionary-packs-spec', ...header, packs }, stamp, asked, handlers }
}

export const loopback = (url: URL): Refusal | null => (url.hostname === '127.0.0.1' ? null : 'host')
export const newDir = (): string => mkdtempSync(join(tmpdir(), 'dict-hub-'))

/** A hub on a data folder: the packs it holds and the downloads, wired as the addon wires them. */
export async function hub(from: Release, over: Partial<PackDownloadsDeps> = {}, dir = newDir()): Promise<Hub> {
  const lines: string[] = []
  const log = { info: (m: string) => void lines.push(`info ${m}`), warn: (m: string) => void lines.push(`warn ${m}`) }
  const packs = await openInstalledPacks(dir, log, { pinned: from.pinned })
  sets.push(packs)
  const downloads = createPackDownloads({ dir, baseUrl: from.url, pinned: from.pinned, log, packs, permits: loopback, ...over })
  running.push(downloads)
  return { dir, packs, downloads, lines }
}

/** A folder that already holds the German pack, installed by hand with its manifest. */
export function withGerman(from: Release): string {
  const dir = newDir()
  copyFileSync(join(from.dir, 'de-it.sqlite'), join(dir, 'de-it.sqlite'))
  const manifest: PackManifest = { ...header, packs: [from.stamp('de-it.sqlite')] }
  writeFileSync(join(dir, MANIFEST_FILE), JSON.stringify(manifest))
  return dir
}

export const parts = (dir: string): readonly string[] => readdirSync(dir).filter((name) => name.endsWith(PART_SUFFIX))
export const packAsks = (from: Release): number => (from.asked.get('de-it.sqlite') ?? 0) + (from.asked.get('it-de.sqlite') ?? 0)
export const total = (from: Release): number => from.pinned.packs.reduce((sum, pack) => sum + pack.bytes, 0)

export async function until(holds: () => boolean): Promise<void> {
  for (let tries = 0; tries < 400; tries += 1) {
    if (holds()) return
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
  throw new Error('what the spec waits for did not happen')
}

/** Offers and downloads, to the end. */
export async function fetchAll(at: Hub, pair = 'it-de'): Promise<void> {
  at.downloads.ask(pair, 'offer')
  await at.downloads.idle()
  at.downloads.ask(pair, 'download')
  await at.downloads.idle()
}

/** Offers and downloads, until the first bytes are on the hub. */
export async function fetchUntilHalf(at: Hub): Promise<void> {
  at.downloads.ask('it-de', 'offer')
  await at.downloads.idle()
  at.downloads.ask('it-de', 'download')
  await until(() => {
    const job = at.downloads.status('it-de').job
    return job.kind === 'running' && job.received > 0
  })
}

/** Serves these bytes as a pack, with no announced length. */
export const serve = (bytes: Buffer): Handler => (_req, res) => {
  res.writeHead(200)
  res.end(bytes)
}

/** Serves the first half of a pack and then waits for the spec. */
export function halfThenWait(from: Release, file: string): { readonly finish: () => void } {
  const bytes = readFileSync(join(from.dir, file))
  let finish = (): void => undefined
  from.handlers.set(file, (_req, res) => {
    res.writeHead(200, { 'content-length': bytes.length })
    res.write(bytes.subarray(0, bytes.length / 2))
    finish = () => res.end(bytes.subarray(bytes.length / 2))
  })
  return { finish: () => finish() }
}
