import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ContentUnreadableError, IdiomDeckSchema, LevelIndexSchema, UnitFileSchema, type Catalog, type CatalogLevel, type CatalogStories, type LevelIndex } from '../../../shared/content-schema.js'
import { ContentCache } from '../content-cache.js'
import { cachedFetchers, catalogThroughCache } from '../cached-fetchers.js'
import { FileStoreError, type FileStore } from '../file-store.js'
import type { LevelFetchers } from '../level-loader.js'
import { StoryShelf } from '../stories/fetch.js'
import { sampleStory } from '../../../content-build/__tests__/sample-story.js'

const readJson = (path: string): unknown => JSON.parse(readFileSync(new URL(`../../../../content/en-it/a1/${path}`, import.meta.url), 'utf8'))
const unitA = UnitFileSchema.parse(readJson('meeting-people.json'))
const source = readJson('index.json')
const index: LevelIndex = LevelIndexSchema.parse({ ...(typeof source === 'object' && source !== null ? source : {}), units: [{ id: unitA.id, title: unitA.title, bytes: 1, hash: 'aaaaaaaaaaaaaaaa', lessons: [] }], idioms: null })
const entry: CatalogLevel = {
  pair: 'en-it', from: 'en', to: 'it', level: 'A1', title: 'A1', version: '1.0.0',
  index: { bytes: 1, hash: '0000000000000001' },
  units: [{ id: unitA.id, bytes: 1, hash: 'aaaaaaaaaaaaaaaa', lessons: 1, exercises: 1, items: 1 }],
  idioms: null,
}

function memoryStore(): FileStore & { readonly files: Map<string, string> } {
  const files = new Map<string, string>()
  return {
    files,
    has: async (name) => files.has(name),
    read: async (name) => files.get(name) ?? null,
    write: async (name, text) => {
      files.set(name, text)
    },
    remove: async (name) => {
      files.delete(name)
    },
    list: async () => [...files.keys()],
  }
}

function hub(down: { value: boolean }, calls: string[]): LevelFetchers {
  const guard = (what: string): void => {
    calls.push(what)
    if (down.value) throw new Error('no network')
  }
  return {
    index: async () => (guard('index'), index),
    unit: async () => (guard('unit'), unitA),
    idioms: async () => (guard('idioms'), IdiomDeckSchema.parse({ schemaVersion: unitA.schemaVersion, pair: 'en-it', level: 'A1', idioms: [] })),
  }
}

describe('the course behind the phone copy', () => {
  it('keeps the index it reads and answers from the kept copy when the hub cannot be reached', async () => {
    const down = { value: false }
    const store = memoryStore()
    const fetchers = cachedFetchers(hub(down, []), new ContentCache(store))
    expect((await fetchers.index(entry)).title).toBe(index.title)
    down.value = true
    expect((await fetchers.index(entry)).title).toBe(index.title)
  })

  it('has no answer for an index it never kept when the hub cannot be reached', async () => {
    const fetchers = cachedFetchers(hub({ value: true }, []), new ContentCache(memoryStore()))
    await expect(fetchers.index(entry)).rejects.toThrow('no network')
  })

  it('does not keep a unit it only read, and asks the hub again next time', async () => {
    const calls: string[] = []
    const store = memoryStore()
    const fetchers = cachedFetchers(hub({ value: false }, calls), new ContentCache(store))
    await fetchers.unit(entry, unitA.id)
    await fetchers.unit(entry, unitA.id)
    expect(calls).toEqual(['unit', 'unit'])
    expect([...store.files.keys()]).toEqual([])
  })

  it('reads a unit kept on the phone with no request, even with no network', async () => {
    const calls: string[] = []
    const cache = new ContentCache(memoryStore())
    await cache.write('unit', 'aaaaaaaaaaaaaaaa', JSON.stringify(unitA))
    const fetchers = cachedFetchers(hub({ value: true }, calls), cache)
    expect((await fetchers.unit(entry, unitA.id)).id).toBe(unitA.id)
    expect(calls).toEqual([])
  })

  it('treats a half-written kept unit as not kept', async () => {
    const calls: string[] = []
    const cache = new ContentCache(memoryStore())
    await cache.write('unit', 'aaaaaaaaaaaaaaaa', '{"id":')
    const fetchers = cachedFetchers(hub({ value: false }, calls), cache)
    expect((await fetchers.unit(entry, unitA.id)).id).toBe(unitA.id)
    expect(calls).toEqual(['unit'])
  })

  it('does not hide a damaged index behind an older copy: that is the hub answering, not an outage', async () => {
    const cache = new ContentCache(memoryStore())
    await cache.write('index', entry.index.hash, JSON.stringify(index))
    const damaged: LevelFetchers = { ...hub({ value: false }, []), index: async () => Promise.reject(new ContentUnreadableError({ ok: false, reason: 'unreadable', message: 'x' })) }
    await expect(cachedFetchers(damaged, cache).index(entry)).rejects.toBeInstanceOf(ContentUnreadableError)
  })

  it('a store that cannot write leaves the online read working', async () => {
    const broken: FileStore = { has: async () => false, read: async () => null, write: async () => Promise.reject(new Error('no space')), remove: async () => undefined, list: async () => [] }
    const fetchers = cachedFetchers(hub({ value: false }, []), new ContentCache(broken))
    expect((await fetchers.index(entry)).title).toBe(index.title)
  })

  it('says which units are on the phone: a file that parses is kept, a damaged one is absent, an unreadable one is unknown', async () => {
    const store = memoryStore()
    const cache = new ContentCache(store)
    await cache.write('unit', 'aaaaaaaaaaaaaaaa', JSON.stringify(unitA))
    await cache.write('unit', 'cccccccccccccccc', '{"id":')
    const flaky: FileStore = { ...store, read: async (name) => (name.includes('dddddddddddddddd') ? Promise.reject(new Error('io')) : store.read(name)) }
    const statuses = await new ContentCache(flaky).unitStatuses(['aaaaaaaaaaaaaaaa', 'bbbbbbbbbbbbbbbb', 'cccccccccccccccc', 'dddddddddddddddd'])
    expect([...statuses]).toEqual([['aaaaaaaaaaaaaaaa', 'kept'], ['bbbbbbbbbbbbbbbb', 'absent'], ['cccccccccccccccc', 'absent'], ['dddddddddddddddd', 'unknown']])
    await cache.remove('unit', 'aaaaaaaaaaaaaaaa')
    expect((await cache.unitStatuses(['aaaaaaaaaaaaaaaa'])).get('aaaaaaaaaaaaaaaa')).toBe('absent')
  })

  it('a write that fails says why', async () => {
    const full: FileStore = { ...memoryStore(), write: async () => Promise.reject(new FileStoreError('quota')) }
    expect(await new ContentCache(full).write('unit', 'aaaaaaaaaaaaaaaa', 'x')).toBe('quota')
    expect(await new ContentCache(memoryStore()).write('unit', 'aaaaaaaaaaaaaaaa', 'x')).toBeNull()
    const odd: FileStore = { ...memoryStore(), write: async () => Promise.reject(new Error('boom')) }
    expect(await new ContentCache(odd).write('unit', 'aaaaaaaaaaaaaaaa', 'x')).toBe('io-error')
  })
})

describe('the catalog behind the phone copy', () => {
  const catalog: Catalog = { schemaVersion: 2, generatedAt: '2026-01-01T00:00:00Z', levels: [entry], placements: [], grammars: [], stories: [] }
  it('keeps the catalog it reads and answers from it when the hub cannot be reached', async () => {
    const cache = new ContentCache(memoryStore())
    expect(await catalogThroughCache(async () => catalog, cache)).toEqual(catalog)
    expect(await catalogThroughCache(async () => Promise.reject(new Error('no network')), cache)).toEqual(catalog)
  })
  it('fails with the hub error when nothing is kept, and never swaps in an old catalog for a catalog the app cannot read', async () => {
    const cache = new ContentCache(memoryStore())
    await expect(catalogThroughCache(async () => Promise.reject(new Error('no network')), cache)).rejects.toThrow('no network')
    await catalogThroughCache(async () => catalog, cache)
    await expect(catalogThroughCache(async () => Promise.reject(new ContentUnreadableError({ ok: false, reason: 'needs-newer-app', found: 99 })), cache)).rejects.toBeInstanceOf(ContentUnreadableError)
  })
})

describe('pruning what the catalog no longer lists', () => {
  const catalog: Catalog = { schemaVersion: 2, generatedAt: '2026-01-01T00:00:00Z', levels: [entry, { ...entry, pair: 'de-it', index: { bytes: 1, hash: '0000000000000002' }, units: [{ id: 'u2', bytes: 1, hash: 'bbbbbbbbbbbbbbbb', lessons: 1, exercises: 1, items: 1 }] }], placements: [], grammars: [], stories: [] }
  async function seeded(): Promise<{ store: ReturnType<typeof memoryStore>; cache: ContentCache }> {
    const store = memoryStore()
    const cache = new ContentCache(store)
    for (const h of ['aaaaaaaaaaaaaaaa', 'bbbbbbbbbbbbbbbb', 'oldoldoldoldold1']) await cache.write('unit', h, '{}')
    await cache.write('index', '0000000000000001', '{}')
    await cache.write('index', 'oldoldoldoldold2', '{}')
    return { store, cache }
  }

  it('after a new catalog is read and kept, removes the files it no longer names, and only those, across every language pair', async () => {
    const { store, cache } = await seeded()
    await catalogThroughCache(async () => catalog, cache)
    expect([...store.files.keys()].sort()).toEqual(['catalog.json', 'index-0000000000000001.json', 'unit-aaaaaaaaaaaaaaaa.json', 'unit-bbbbbbbbbbbbbbbb.json'])
  })

  it('a catalog read again keeps the stories on the phone and their list, and drops a story it lists under another hash', async () => {
    const story = sampleStory()
    const file = { id: story.id, after: story.after, level: story.level, bytes: 1, hash: 'cccccccccccccccc' }
    const listed: CatalogStories = { pair: 'it-de', index: { bytes: 1, hash: 'dddddddddddddddd' }, files: [file] }
    const told: Catalog = { ...catalog, stories: [listed] }
    const { store, cache } = await seeded()
    const shelf = new StoryShelf({ storyIndex: async () => ({ schemaVersion: 2, pair: 'it-de', stories: [] }), story: async () => story }, cache)
    // the list is read and the story comes with its unit, the way the app brings them
    await shelf.index(listed)
    await shelf.bring('it-de', file)
    const stories = (): string[] => [...store.files.keys()].filter((name) => name.startsWith('stor')).sort()
    expect(stories()).toEqual(['stories-dddddddddddddddd.json', 'story-cccccccccccccccc.json'])
    await catalogThroughCache(async () => told, cache)
    expect(stories()).toEqual(['stories-dddddddddddddddd.json', 'story-cccccccccccccccc.json'])
    await catalogThroughCache(async () => ({ ...told, stories: [{ ...listed, files: [{ ...file, hash: 'eeeeeeeeeeeeeeee' }] }] }), cache)
    expect(stories()).toEqual(['stories-dddddddddddddddd.json'])
  })

  it('removes nothing when the read failed, or when the new catalog could not be kept', async () => {
    const { store, cache } = await seeded()
    const before = [...store.files.keys()].length
    await expect(catalogThroughCache(async () => Promise.reject(new Error('no network')), cache)).rejects.toThrow()
    expect(store.files.size).toBe(before)
    const noWrite = new ContentCache({ ...store, write: async (name, text) => (name === 'catalog.json' ? Promise.reject(new FileStoreError('quota')) : store.write(name, text)) })
    await catalogThroughCache(async () => catalog, noWrite)
    expect(store.files.size).toBe(before)
  })
})
