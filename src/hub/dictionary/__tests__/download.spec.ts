import { existsSync, mkdirSync, readdirSync, readFileSync, rmdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { LICENCE_FILE, MANIFEST_FILE, PackManifestSchema } from '../../../shared/dictionary/manifest.js'
import { packLicenceText } from '../../../shared/dictionary/sources.js'
import { K } from '../../../dictionary-build/__tests__/wikdict-fixture.js'
import { PART_SUFFIX } from '../folder.js'
import type { PackPlacement } from '../install.js'
import { closeAll, fetchAll, fetchUntilHalf, halfThenWait, hub, packAsks, parts, release, serve, total, until, withGerman, type Handler, type Release } from './download-fixture.js'

afterEach(closeAll)

const idle = { kind: 'idle' } as const
const manifestOf = (dir: string): unknown => PackManifestSchema.parse(JSON.parse(readFileSync(join(dir, MANIFEST_FILE), 'utf8')))

describe('the download of the dictionary packs', () => {
  it('asks nothing of the network until a person asks to download: what there is to download is written in the addon', async () => {
    const from = await release()
    const at = await hub(from)
    expect(at.downloads.status('it-de')).toEqual({ pair: 'it-de', installed: false, update: false, job: idle })
    expect(at.downloads.ask('it-de', 'offer').job).toEqual({ kind: 'looking' })
    await at.downloads.idle()
    expect(at.downloads.status('it-de').job).toEqual({ kind: 'offered', bytes: total(from) })
    expect([...from.asked.keys()]).toEqual([])
  })

  it('downloads the pinned files and nothing else, checks them and opens the packs of the pair', async () => {
    const from = await release()
    const at = await hub(from)
    at.downloads.ask('it-de', 'offer')
    await at.downloads.idle()
    expect(at.downloads.ask('it-de', 'download').job).toEqual({ kind: 'running', received: 0, bytes: total(from) })
    await at.downloads.idle()
    expect(at.downloads.status('it-de')).toEqual({ pair: 'it-de', installed: true, update: false, job: idle })
    expect([...from.asked.keys()].sort()).toEqual(['de-it.sqlite', 'it-de.sqlite'])
    expect(at.packs.get('de', 'it')?.byKey(K.fahrt)?.head).toBe('Fahrt')
    expect(at.packs.get('it', 'de')).not.toBeNull()
    expect(at.packs.sources().packs.map((pack) => `${pack.head}-${pack.target}`).sort()).toEqual(['de-it', 'it-de'])
    const { release: _tag, ...manifest } = from.pinned
    expect(manifestOf(at.dir)).toEqual(manifest)
    expect(readFileSync(join(at.dir, LICENCE_FILE), 'utf8')).toBe(packLicenceText('de-it, it-de', '2026-11-25'))
    expect(parts(at.dir)).toEqual([])
  })

  it('does not download again a pack that is on the hub with the pinned checksum, and keeps the packs of other pairs in the manifest', async () => {
    const from = await release()
    const dir = withGerman(from)
    const other = { file: 'en-it.sqlite', head: 'en', target: 'it', bytes: 1, sha256: '0'.repeat(64), entries: 1, forms: 0 }
    writeFileSync(join(dir, MANIFEST_FILE), JSON.stringify({ ...from.pinned, release: undefined, packs: [from.stamp('de-it.sqlite'), other] }))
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
    expect(at.downloads.status('it-de')).toEqual({ pair: 'it-de', installed: true, update: false, job: idle })
    expect(packAsks(from)).toBe(1)
  })

  it('installs without a download a pinned file somebody placed on the hub', async () => {
    const from = await release()
    const at = await hub(from, {}, withGerman(from))
    writeFileSync(join(at.dir, 'it-de.sqlite'), readFileSync(join(from.dir, 'it-de.sqlite')))
    at.downloads.ask('it-de', 'offer')
    await at.downloads.idle()
    expect(at.downloads.status('it-de').job).toEqual({ kind: 'offered', bytes: 0 })
    at.downloads.ask('it-de', 'download')
    await at.downloads.idle()
    expect(at.downloads.status('it-de')).toEqual({ pair: 'it-de', installed: true, update: false, job: idle })
    expect(packAsks(from)).toBe(0)
  })

  it.each([
    ['a file with another checksum', (from: Release) => serve(Buffer.alloc(from.stamp('it-de.sqlite').bytes, 7)), 'checksum'],
    ['a body that ends early', (from: Release) => serve(readFileSync(join(from.dir, 'it-de.sqlite')).subarray(0, 1000)), 'truncated'],
    ['a body longer than the pinned size', (from: Release) => serve(Buffer.concat([readFileSync(join(from.dir, 'it-de.sqlite')), Buffer.alloc(1)])), 'too-large'],
    ['a connection that breaks half-way', (from: Release): Handler => (_req, res) => {
      res.writeHead(200, { 'content-length': from.stamp('it-de.sqlite').bytes })
      res.write(Buffer.alloc(1000), () => res.destroy())
    }, 'network'],
  ] as const)('refuses %s, leaves the pack that was there and no partial file, and starts afresh when asked again', async (_name, handler, reason) => {
    const from = await release()
    const at = await hub(from, {}, withGerman(from))
    from.handlers.set('it-de.sqlite', handler(from))
    await fetchAll(at)
    expect(at.downloads.status('it-de')).toEqual({ pair: 'it-de', installed: false, update: false, job: { kind: 'failed', reason } })
    expect(readdirSync(at.dir).sort()).toEqual(['de-it.sqlite', MANIFEST_FILE])
    expect(at.packs.get('de', 'it')?.byKey(K.fahrt)?.head).toBe('Fahrt')
    expect(at.lines.filter((line) => line.startsWith('warn'))).toEqual([expect.stringContaining(`(${reason})`)])
    // A failed download is over: only a new look starts another, from the files the hub holds then.
    from.handlers.clear()
    expect(at.downloads.ask('it-de', 'download').job).toEqual({ kind: 'failed', reason })
    expect(at.downloads.ask('it-de', 'offer').job).toEqual({ kind: 'looking' })
    await at.downloads.idle()
    expect(at.downloads.status('it-de').job).toEqual({ kind: 'offered', bytes: from.stamp('it-de.sqlite').bytes })
    at.downloads.ask('it-de', 'download')
    await at.downloads.idle()
    expect(at.downloads.status('it-de')).toEqual({ pair: 'it-de', installed: true, update: false, job: idle })
  })

  it('puts a failure away when the person dismisses it', async () => {
    const from = await release()
    const at = await hub(from)
    from.handlers.set('de-it.sqlite', (_req, res) => void res.writeHead(503).end())
    await fetchAll(at)
    expect(at.downloads.status('it-de').job).toEqual({ kind: 'failed', reason: 'network' })
    expect(at.downloads.ask('it-de', 'cancel').job).toEqual(idle)
    expect(parts(at.dir)).toEqual([])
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
    expect(at.downloads.ask('de-it', 'remove').job.kind).toBe('running')
    expect(parts(at.dir)).toEqual([`de-it.sqlite${PART_SUFFIX}`])
    held.finish()
    await at.downloads.idle()
    expect(at.downloads.status('de-it')).toEqual({ pair: 'de-it', installed: true, update: false, job: idle })
    expect(from.asked.get('de-it.sqlite')).toBe(1)
    expect(from.asked.get('it-de.sqlite')).toBe(1)
  })

  it('stops when the person cancels: the offer is back, nothing partial stays, and the pack that was there still answers', async () => {
    const from = await release()
    const at = await hub(from, {}, withGerman(from))
    halfThenWait(from, 'it-de.sqlite')
    await fetchUntilHalf(at)
    at.downloads.ask('it-de', 'cancel')
    await at.downloads.idle()
    expect(at.downloads.status('it-de')).toEqual({ pair: 'it-de', installed: false, update: false, job: { kind: 'offered', bytes: from.stamp('it-de.sqlite').bytes } })
    expect(readdirSync(at.dir).sort()).toEqual(['de-it.sqlite', MANIFEST_FILE])
    expect(at.packs.get('de', 'it')?.byKey(K.fahrt)?.head).toBe('Fahrt')
    expect(at.lines.filter((line) => line.startsWith('warn'))).toEqual([])
    expect(at.downloads.ask('it-de', 'cancel').job).toEqual(idle)
  })

  it('does not stop for a cancel that arrives while the files are being put in place', async () => {
    const from = await release()
    let open = (): void => undefined
    const gate = new Promise<void>((resolve) => { open = resolve })
    let installing = false
    const set = await hub(from)
    // The same folder and the same packs, behind an installation that waits for the spec.
    const slow = { stamp: set.packs.stamp, remove: set.packs.remove, install: async (placements: readonly PackPlacement[]): Promise<void> => { installing = true; await gate; await set.packs.install(placements) } }
    const at = await hub(from, { packs: slow }, set.dir)
    at.downloads.ask('it-de', 'offer')
    await at.downloads.idle()
    at.downloads.ask('it-de', 'download')
    await until(() => installing)
    expect(at.downloads.ask('it-de', 'cancel').job.kind).toBe('running')
    open()
    await at.downloads.idle()
    expect(at.downloads.status('it-de')).toEqual({ pair: 'it-de', installed: true, update: false, job: idle })
    expect(set.packs.get('it', 'de')).not.toBeNull()
  })

  it('survives a restart half-way: the partial file is removed, the pack that was there opens, and a new download ends well', async () => {
    const from = await release()
    const dir = withGerman(from)
    const first = await hub(from, {}, dir)
    halfThenWait(from, 'it-de.sqlite')
    await fetchUntilHalf(first)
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
    expect(second.downloads.status('it-de')).toEqual({ pair: 'it-de', installed: false, update: false, job: idle })
    await fetchAll(second)
    expect(second.downloads.status('it-de')).toEqual({ pair: 'it-de', installed: true, update: false, job: idle })
  })

  it('says the disk is full before it downloads anything, and tries when the free space is not known', async () => {
    const from = await release()
    const at = await hub(from, { freeBytes: async () => 1000 })
    await fetchAll(at)
    expect(at.downloads.status('it-de').job).toEqual({ kind: 'failed', reason: 'no-space' })
    expect(packAsks(from)).toBe(0)
    const unknown = await hub(from, { freeBytes: async () => null })
    await fetchAll(unknown)
    expect(unknown.downloads.status('it-de').installed).toBe(true)
  })

  it('says there is nothing for a pair the addon pins no pack for', async () => {
    const from = await release()
    const at = await hub(from)
    await fetchAll(at, 'it-en')
    expect(at.downloads.status('it-en')).toEqual({ pair: 'it-en', installed: false, update: false, job: { kind: 'failed', reason: 'not-offered' } })
    expect([...from.asked.keys()]).toEqual([])
  })

  it('removes the packs of a pair when asked: the files go, the other pairs stay, and the download is offered again', async () => {
    const from = await release()
    const at = await hub(from)
    await fetchAll(at)
    expect(at.downloads.ask('de-it', 'remove')).toEqual({ pair: 'de-it', installed: false, update: false, job: idle })
    expect(at.packs.get('de', 'it')).toBeNull()
    expect(at.packs.state('de', 'it')).toBe('absent')
    expect(readdirSync(at.dir).sort()).toEqual([LICENCE_FILE, MANIFEST_FILE])
    expect(manifestOf(at.dir)).toMatchObject({ packs: [] })
    await fetchAll(at)
    expect(at.downloads.status('it-de').installed).toBe(true)
  })

  it('leaves the packs answering when the removal cannot be written down, says so, and a second removal deletes the files', async () => {
    const from = await release()
    const at = await hub(from)
    await fetchAll(at)
    const before = manifestOf(at.dir)
    // The manifest is written through this name: a folder there makes the write fail, as a full disk would.
    const blocker = join(at.dir, `${LICENCE_FILE}${PART_SUFFIX}`)
    mkdirSync(blocker)
    expect(at.downloads.ask('it-de', 'remove')).toEqual({ pair: 'it-de', installed: true, update: false, job: { kind: 'failed', reason: 'disk' } })
    expect(at.lines.some((line) => line.startsWith('warn the dictionary packs of de-it were not removed'))).toBe(true)
    expect(at.packs.state('de', 'it')).toBe('ready')
    expect(at.packs.state('it', 'de')).toBe('ready')
    expect(at.packs.get('de', 'it')?.byKey(K.fahrt)?.head).toBe('Fahrt')
    expect(manifestOf(at.dir)).toEqual(before)
    expect(existsSync(join(at.dir, 'de-it.sqlite')) && existsSync(join(at.dir, 'it-de.sqlite'))).toBe(true)

    rmdirSync(blocker)
    expect(at.downloads.ask('it-de', 'remove')).toEqual({ pair: 'it-de', installed: false, update: false, job: idle })
    expect(readdirSync(at.dir).sort()).toEqual([LICENCE_FILE, MANIFEST_FILE])
    expect(manifestOf(at.dir)).toMatchObject({ packs: [] })
  })

  it('deletes on a removal a file left under a name of the pair that nothing names, and no other file', async () => {
    const from = await release()
    const at = await hub(from)
    await fetchAll(at)
    at.downloads.ask('it-de', 'remove')
    // What a hub killed between the manifest and the deletion leaves: the file, named by nothing.
    writeFileSync(join(at.dir, 'de-it.sqlite'), 'an older pack')
    writeFileSync(join(at.dir, 'en-it.sqlite'), 'a pack of another pair, placed by hand')
    writeFileSync(join(at.dir, 'notes.sqlite'), 'not a pack name')
    expect(at.downloads.ask('it-de', 'remove').job).toEqual(idle)
    expect(readdirSync(at.dir).sort()).toEqual([LICENCE_FILE, 'en-it.sqlite', MANIFEST_FILE, 'notes.sqlite'].sort())
    expect(at.lines.some((line) => line.includes('de-it.sqlite is named by nothing'))).toBe(true)
  })
})
