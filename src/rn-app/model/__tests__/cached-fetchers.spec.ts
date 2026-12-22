import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ContentUnreadableError, IdiomDeckSchema, LevelIndexSchema, UnitFileSchema, type Catalog, type CatalogLevel, type LevelIndex } from '../../../shared/content-schema.js'
import { ContentCache } from '../content-cache.js'
import { cachedFetchers, catalogThroughCache } from '../cached-fetchers.js'
import type { FileStore } from '../file-store.js'
import type { LevelFetchers } from '../level-loader.js'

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
    const broken: FileStore = { has: async () => false, read: async () => null, write: async () => Promise.reject(new Error('no space')), remove: async () => undefined }
    const fetchers = cachedFetchers(hub({ value: false }, []), new ContentCache(broken))
    expect((await fetchers.index(entry)).title).toBe(index.title)
  })

  it('says which units are on the phone', async () => {
    const cache = new ContentCache(memoryStore())
    await cache.write('unit', 'aaaaaaaaaaaaaaaa', 'x')
    expect([...(await cache.keptUnits(['aaaaaaaaaaaaaaaa', 'bbbbbbbbbbbbbbbb']))]).toEqual(['aaaaaaaaaaaaaaaa'])
    await cache.remove('unit', 'aaaaaaaaaaaaaaaa')
    expect((await cache.keptUnits(['aaaaaaaaaaaaaaaa'])).size).toBe(0)
  })
})

describe('the catalog behind the phone copy', () => {
  const catalog: Catalog = { schemaVersion: 2, generatedAt: '2026-01-01T00:00:00Z', levels: [entry], placements: [] }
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
