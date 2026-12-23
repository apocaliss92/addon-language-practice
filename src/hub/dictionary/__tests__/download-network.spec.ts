import { readdirSync } from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import { K } from '../../../dictionary-build/__tests__/wikdict-fixture.js'
import { PinnedPacksSchema } from '../../../shared/dictionary/manifest.js'
import { releaseOnly } from '../fetch.js'
import { PACK_RELEASE_URL, PINNED_PACKS } from '../pinned.js'
import { closeAll, fetchAll, hub, packAsks, parts, release, withGerman, type Release } from './download-fixture.js'

afterEach(closeAll)

describe('the place the packs are downloaded from', () => {
  it('is one https address that ends with the pinned release, and the pinned list names each direction by its own file', () => {
    expect(new URL(PACK_RELEASE_URL).protocol).toBe('https:')
    expect(PACK_RELEASE_URL.endsWith(`/${PINNED_PACKS.release}`)).toBe(true)
    expect(PINNED_PACKS.packs.map((pack) => pack.file).sort()).toEqual(['de-it.sqlite', 'en-it.sqlite', 'it-de.sqlite', 'it-en.sqlite'])
    for (const pack of PINNED_PACKS.packs) expect(pack.file).toBe(`${pack.head}-${pack.target}.sqlite`)
    const [first] = PINNED_PACKS.packs
    expect(PinnedPacksSchema.safeParse({ ...PINNED_PACKS, packs: [{ ...first, file: 'it-en.sqlite' }] }).success).toBe(false)
  })

  it('asks only https addresses: the address of the packs, and every redirect', async () => {
    const from = await release()
    const strict = await hub(from, { permits: undefined })
    await fetchAll(strict)
    expect(strict.downloads.status('it-de').job).toEqual({ kind: 'failed', reason: 'insecure' })
    expect([...from.asked.keys()]).toEqual([])

    // A redirect to an address that is allowed is followed; one to an address that is not is refused.
    const at = await hub(from)
    from.handlers.set('de-it.sqlite', (_req, res) => void res.writeHead(302, { location: `${from.url}/moved.sqlite` }).end())
    from.handlers.set('moved.sqlite', (req, res) => {
      from.handlers.delete('de-it.sqlite')
      void fetch(`${from.url}/de-it.sqlite`).then(async (answer) => res.writeHead(200).end(Buffer.from(await answer.arrayBuffer())))
      void req
    })
    from.handlers.set('it-de.sqlite', (_req, res) => void res.writeHead(302, { location: from.url.replace('127.0.0.1', 'localhost') + '/it-de.sqlite' }).end())
    await fetchAll(at)
    expect(from.asked.get('moved.sqlite')).toBe(1)
    expect(at.downloads.status('it-de').job).toEqual({ kind: 'failed', reason: 'host' })
    expect(from.asked.get('it-de.sqlite')).toBe(1)
    expect(parts(at.dir)).toEqual([])
  })

  it('follows a redirect only to a host the packs are served from, and names a refused host in the log', async () => {
    const from = await release()
    const permits = releaseOnly('https://github.com/someone/some-addon/releases/download/tag')
    const allowed = ['https://github.com/a', 'https://release-assets.githubusercontent.com/a', 'https://objects.githubusercontent.com/a']
    for (const url of allowed) expect(permits(new URL(url))).toBeNull()
    for (const url of ['https://example.org/a', 'https://github.com.example.org/a', 'https://notgithub.com/a', 'https://evilgithubusercontent.com/a', 'https://127.0.0.1/a']) expect(permits(new URL(url))).toBe('host')
    expect(permits(new URL('http://github.com/a'))).toBe('insecure')
    // A mirror named as the place of the packs is itself allowed, and nothing else beside the hosts above.
    expect(releaseOnly('https://packs.example.org/release')(new URL('https://packs.example.org/x'))).toBeNull()

    // The hub with the real rule over a spec place it accepts: only the redirect is judged.
    const real = releaseOnly(PACK_RELEASE_URL)
    const at = await hub(from, { permits: (url) => (url.hostname === '127.0.0.1' ? null : real(url)) })
    from.handlers.set('de-it.sqlite', (_req, res) => void res.writeHead(302, { location: 'https://packs.example.org/de-it.sqlite' }).end())
    await fetchAll(at)
    expect(at.downloads.status('it-de').job).toEqual({ kind: 'failed', reason: 'host' })
    expect(at.lines.some((line) => line.startsWith('warn') && line.includes('packs.example.org is not a host the packs are served from'))).toBe(true)
    expect(parts(at.dir)).toEqual([])
  })

  it.each([
    ['a file that is not published', (from: Release) => from.handlers.set('de-it.sqlite', (_req, res) => void res.writeHead(404).end()), 'not-published'],
    ['a place that answers an error', (from: Release) => from.handlers.set('de-it.sqlite', (_req, res) => void res.writeHead(503).end()), 'network'],
    ['a redirect with no address', (from: Release) => from.handlers.set('de-it.sqlite', (_req, res) => void res.writeHead(302).end()), 'network'],
    ['a redirect to something that is not an address', (from: Release) => from.handlers.set('de-it.sqlite', (_req, res) => void res.writeHead(302, { location: 'http://[' }).end()), 'network'],
    ['a redirect that never ends', (from: Release) => from.handlers.set('de-it.sqlite', (_req, res) => void res.writeHead(302, { location: `${from.url}/de-it.sqlite` }).end()), 'network'],
  ] as const)('names %s as the failure of the place, and leaves nothing on the disk', async (_name, set, reason) => {
    const from = await release()
    const at = await hub(from)
    set(from)
    await fetchAll(at)
    expect(at.downloads.status('it-de')).toEqual({ pair: 'it-de', installed: false, update: false, job: { kind: 'failed', reason } })
    expect(readdirSync(at.dir)).toEqual([])
  })

  it('gives up a place that never sends the headers of its answer, after the stall limit', async () => {
    const from = await release()
    const at = await hub(from, { stallMs: 60 })
    from.handlers.set('de-it.sqlite', () => undefined)
    const started = Date.now()
    await fetchAll(at)
    expect(at.downloads.status('it-de').job).toEqual({ kind: 'failed', reason: 'network' })
    expect(Date.now() - started).toBeLessThan(5000)
    expect(at.lines.filter((line) => line.startsWith('warn'))).toEqual([expect.stringContaining('no answer for 60 ms')])
    expect(parts(at.dir)).toEqual([])
  })

  it('gives up a body that stops arriving, after the stall limit', async () => {
    const from = await release()
    const at = await hub(from, { stallMs: 60 })
    from.handlers.set('de-it.sqlite', (_req, res) => {
      res.writeHead(200, { 'content-length': from.stamp('de-it.sqlite').bytes })
      res.write(Buffer.alloc(1000))
    })
    await fetchAll(at)
    expect(at.downloads.status('it-de').job).toEqual({ kind: 'failed', reason: 'network' })
    expect(at.lines.filter((line) => line.startsWith('warn'))).toEqual([expect.stringContaining('nothing arrived for 60 ms')])
    expect(parts(at.dir)).toEqual([])
  })

  it('keeps a hub with no way out working with a pack placed by hand', async () => {
    const from = await release()
    const at = await hub(from, { baseUrl: 'http://127.0.0.1:9/release' }, withGerman(from))
    await fetchAll(at)
    expect(at.downloads.status('it-de').job).toEqual({ kind: 'failed', reason: 'network' })
    expect(at.packs.get('de', 'it')?.byKey(K.fahrt)?.head).toBe('Fahrt')
    expect(packAsks(from)).toBe(0)
  })
})
