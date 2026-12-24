/** The id maps come from the content itself, for every pair, on the hub and on the phone (planning#1396 review). */
import { createServer, type Server } from 'node:http'
import { afterEach, describe, expect, it } from 'vitest'
import { build } from '../../content-build/__tests__/helpers.js'
import { idMapOf, loadIdMaps, pairsOfCatalog, registerIdMap } from '../../shared/id-maps.js'
import { readProgress } from '../../shared/progress-read.js'
import { emptyProgress, type StoredCard } from '../../shared/progress.js'
import { loadHubIdMaps } from '../content-maps.js'
import { languageRoutes, type ContentSource } from '../routes.js'

const NOW = new Date('2026-12-22T08:00:00.000Z')
const card: StoredCard = { due: '2026-12-25T08:00:00.000Z', stability: 7.77, difficulty: 5, reps: 3, lapses: 0, lastReview: '2026-12-20T08:00:00.000Z', state: 'review' }
/** `it-de` is not en-it: no list of pairs in the code knows it. */
const PAIR = 'it-de'
const RENAMES = { schemaVersion: 2, pair: PAIR, words: {}, lessons: {}, exercises: {}, renames: { 'hund-alt': 'hund' } }

/** The content exactly as the build writes it, served from memory. */
function builtSource(idMap: unknown): ContentSource {
  const files = new Map(build({ idMap }).files.map((f) => [f.path, f.content]))
  return { read: (path) => (files.has(path) ? Buffer.from(files.get(path) ?? '', 'utf8') : null) }
}

const stored = () => ({ ...emptyProgress(PAIR, NOW), cards: { 'hund-alt:recognise': card, 'hund-alt:gender': card } })
const reread = () => readProgress(JSON.parse(JSON.stringify(stored())), PAIR, NOW)?.progress

afterEach(() => registerIdMap(PAIR, null))

describe('the hub loads the maps from its built content', () => {
  it('registers the map of a pair that is not en-it, and the stored cards of a rename move', async () => {
    expect(Object.keys(reread()?.cards ?? {}).toSorted()).toEqual(['hund-alt:gender', 'hund-alt:recognise'])
    expect(await loadHubIdMaps(builtSource(RENAMES))).toEqual({ failures: [], absent: [] })
    expect(idMapOf(PAIR)?.renames).toEqual({ 'hund-alt': 'hund' })
    expect(Object.keys(reread()?.cards ?? {}).toSorted()).toEqual(['hund:gender', 'hund:recognise'])
  })

  it('has nothing to register for a pair without a map', async () => {
    expect(await loadHubIdMaps(builtSource(undefined))).toEqual({ failures: [], absent: [PAIR] })
    expect(idMapOf(PAIR)).toBeNull()
  })

  it('reports a catalog it cannot use: missing, not JSON, or failing its schema', async () => {
    const good = builtSource(undefined)
    const withCatalog = (text: string | null): ContentSource => ({ read: (path) => (path === 'catalog.json' ? (text === null ? null : Buffer.from(text, 'utf8')) : good.read(path)) })
    for (const text of [null, 'not json', '{"schemaVersion":2,"levels":"nope"}', '{"schemaVersion":3,"levels":[],"placements":[]}']) {
      const loaded = await loadHubIdMaps(withCatalog(text))
      expect(loaded.failures.map((f) => f.pair)).toEqual(['catalog'])
    }
  })

  it('reports a map it cannot read and leaves the pair unmoved', async () => {
    const good = builtSource(undefined)
    const damaged: ContentSource = { read: (path) => (path === `${PAIR}/id-map.json` ? Buffer.from('{"schemaVersion":2,"pair":"it-de","words":"nope"}', 'utf8') : good.read(path)) }
    const { failures } = await loadHubIdMaps(damaged)
    expect(failures.map((f) => f.pair)).toEqual([PAIR])
    expect(idMapOf(PAIR)).toBeNull()
  })
})

describe('the phone loads them from the hub, over the route', () => {
  let server: Server | undefined
  afterEach(async () => {
    await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()))
    server = undefined
  })

  it('fetches /idmap/<pair> for each pair of the catalog and registers it', async () => {
    const content = builtSource(RENAMES)
    const handler = languageRoutes({
      content,
      dictionary: { search: () => ({ hits: [], nextOffset: null, full: false, pack: 'absent', inflected: false }), word: () => ({ found: false, full: false, pack: 'absent' }), falseFriends: () => [], sources: () => ({ sources: [], packs: [] }), pack: { status: (pair) => ({ pair, installed: false, update: false, job: { kind: 'idle' } }), ask: (pair) => ({ pair, installed: false, update: false, job: { kind: 'idle' } }) } },
      store: { get: async () => null, apply: async () => { throw new Error('unused') }, getChoice: async () => null, setChoice: async () => undefined },
      extra: { run: async () => ({ ok: false, reason: 'no-model' }) },
    })
    server = createServer((req, res) => void handler(req, res))
    await new Promise<void>((resolve) => server?.listen(0, '127.0.0.1', resolve))
    const address = server.address()
    if (address === null || typeof address === 'string') throw new Error('no port')
    const base = `http://127.0.0.1:${address.port}`

    const catalog: unknown = await (await fetch(`${base}/catalog`)).json()
    expect(pairsOfCatalog(catalog)).toEqual([PAIR])
    const { failures } = await loadIdMaps(pairsOfCatalog(catalog), async (path) => {
      const [pair] = path.split('/')
      const response = await fetch(`${base}/idmap/${pair}`)
      return response.status === 404 ? null : response.text()
    })
    expect(failures).toEqual([])
    expect(Object.keys(reread()?.cards ?? {}).toSorted()).toEqual(['hund:gender', 'hund:recognise'])
  })
})
