import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CatalogSchema, ContentUnreadableError, contentOrThrow, readContent, IdiomDeckSchema, LevelIndexSchema, UnitFileSchema, type CatalogLevel, type IdiomDeck, type LevelIndex, type UnitFile } from '../../../shared/content-schema.js'
import { HashCache, catalogAskOf, contentStateOf, keepEqualLevels, loadIdioms, loadLevel, loadLevelTolerant, loadLevelsTolerant, type LevelFetchers } from '../level-loader.js'

const readJson = (path: string): unknown => JSON.parse(readFileSync(new URL(`../../../../content/en-it/a1/${path}`, import.meta.url), 'utf8'))
const unitA = UnitFileSchema.parse(readJson('meeting-people.json'))
const unitB = UnitFileSchema.parse(readJson('at-the-cafe.json'))

const entry: CatalogLevel = {
  pair: 'en-it',
  from: 'en',
  to: 'it',
  level: 'A1',
  title: 'A1',
  version: '1.0.0',
  index: { bytes: 1, hash: '0000000000000001' },
  units: [
    { id: unitA.id, bytes: 1, hash: 'aaaaaaaaaaaaaaaa', lessons: 1, exercises: 1, items: 1 },
    { id: unitB.id, bytes: 1, hash: 'bbbbbbbbbbbbbbbb', lessons: 1, exercises: 1, items: 1 },
  ],
  idioms: { bytes: 1, hash: 'cccccccccccccccc', count: 1 },
}

const rawIndex = readJson('index.json')
const indexSource = typeof rawIndex === 'object' && rawIndex !== null ? rawIndex : {}

function fetchers(): { readonly f: LevelFetchers; readonly calls: string[] } {
  const calls: string[] = []
  const index: LevelIndex = LevelIndexSchema.parse({ ...indexSource, units: [unitA, unitB].map((u) => ({ id: u.id, title: u.title, bytes: 1, hash: 'aaaaaaaaaaaaaaaa', lessons: [] })), idioms: null })
  const units: Record<string, UnitFile> = { [unitA.id]: unitA, [unitB.id]: unitB }
  const deck: IdiomDeck | null = null
  return {
    calls,
    f: {
      index: async () => {
        calls.push('index')
        return index
      },
      unit: async (_entry, id) => {
        calls.push(`unit ${id}`)
        const unit = units[id]
        if (unit === undefined) throw new Error('no such unit')
        return unit
      },
      idioms: async () => {
        calls.push('idioms')
        if (deck === null) throw new Error('no deck in this fixture')
        return IdiomDeckSchema.parse(deck)
      },
    },
  }
}

describe('reading a level online', () => {
  it('assembles the level from its index and its units', async () => {
    const { f } = fetchers()
    const level = await loadLevel(entry, f, new HashCache(), new HashCache())
    expect(level.units.map((u) => u.id)).toEqual([unitA.id, unitB.id])
    expect(level.level).toBe('A1')
  })

  it('a file whose hash was already read is not fetched again; a changed hash is', async () => {
    const { f, calls } = fetchers()
    const indexes = new HashCache<LevelIndex>()
    const units = new HashCache<UnitFile>()
    await loadLevel(entry, f, indexes, units)
    await loadLevel(entry, f, indexes, units)
    expect(calls).toEqual(['index', `unit ${unitA.id}`, `unit ${unitB.id}`])
    const changed: CatalogLevel = { ...entry, units: entry.units.map((u, i) => (i === 0 ? { ...u, hash: 'dddddddddddddddd' } : u)) }
    await loadLevel(changed, f, indexes, units)
    expect(calls.filter((c) => c.startsWith('unit'))).toHaveLength(3)
  })

  it('a level without an idiom deck reads as no deck, without a request', async () => {
    const { f, calls } = fetchers()
    expect(await loadIdioms({ ...entry, idioms: null }, f, new HashCache())).toBeNull()
    expect(calls).toEqual([])
  })
})

describe('the three states of the content', () => {
  it('is loading until the hub has answered', () => {
    expect(contentStateOf({ catalog: 'pending', levels: 'pending' })).toBe('loading')
  })
  it('is unreachable when the hub could not be reached, whatever is on the phone', () => {
    expect(contentStateOf({ catalog: 'failed', levels: 'pending' })).toBe('unreachable')
    expect(contentStateOf({ catalog: 'answered', levels: 'failed' })).toBe('unreachable')
  })
  it('is empty when the hub answered with nothing for the pair, which is not the same as unreachable', () => {
    expect(contentStateOf({ catalog: 'answered', levels: 'none' })).toBe('empty')
  })
  it('is ready when the pair has levels', () => {
    expect(contentStateOf({ catalog: 'answered', levels: 'loaded' })).toBe('ready')
  })
})

describe('one unit file that cannot be read', () => {
  it('names a damaged unit and where it sits in the list', async () => {
    const { f } = fetchers()
    const damaged = new ContentUnreadableError({ ok: false, reason: 'unreadable', message: 'x' })
    const broken: LevelFetchers = { ...f, unit: async (e, id) => (id === unitA.id ? Promise.reject(damaged) : f.unit(e, id)) }
    const { gaps } = await loadLevelTolerant(entry, broken, new HashCache(), new HashCache())
    expect(gaps).toEqual([{ id: unitA.id, title: unitA.title, position: 0, reason: 'damaged' }])
  })

  it('names a unit that could not be fetched as unreachable, not damaged', async () => {
    const { f } = fetchers()
    const down: LevelFetchers = { ...f, unit: async (e, id) => (id === unitB.id ? Promise.reject(new Error('503')) : f.unit(e, id)) }
    const { gaps } = await loadLevelTolerant(entry, down, new HashCache(), new HashCache())
    expect(gaps).toEqual([{ id: unitB.id, title: unitB.title, position: 1, reason: 'unreachable' }])
  })

  it('leaves out only that unit, names it, and opens the rest of the level', async () => {
    const { f } = fetchers()
    const broken: LevelFetchers = { ...f, unit: async (e, id) => (id === unitB.id ? Promise.reject(new Error('503')) : f.unit(e, id)) }
    const { content, missing } = await loadLevelTolerant(entry, broken, new HashCache(), new HashCache())
    expect(content.units.map((u) => u.id)).toEqual([unitA.id])
    expect(missing).toEqual([unitB.id])
  })

  it('a retry asks for the missing unit only, and the units already read are the same objects', async () => {
    const { f, calls } = fetchers()
    let down = true
    const flaky: LevelFetchers = { ...f, unit: async (e, id) => (down && id === unitB.id ? Promise.reject(new Error('503')) : f.unit(e, id)) }
    const indexes = new HashCache<LevelIndex>()
    const units = new HashCache<UnitFile>()
    const first = await loadLevelTolerant(entry, flaky, indexes, units)
    down = false
    calls.length = 0
    const second = await loadLevelTolerant(entry, flaky, indexes, units)
    expect(second.missing).toEqual([])
    expect(calls).toEqual([`unit ${unitB.id}`])
    expect(second.content.units[0]).toBe(first.content.units[0])
  })

  it('the strict form still throws, and a failed index fails the level', async () => {
    const { f } = fetchers()
    const broken: LevelFetchers = { ...f, unit: async () => Promise.reject(new Error('503')) }
    await expect(loadLevel(entry, broken, new HashCache(), new HashCache())).rejects.toThrow(/could not read the units/)
    const noIndex: LevelFetchers = { ...f, index: async () => Promise.reject(new Error('503')) }
    await expect(loadLevelTolerant(entry, noIndex, new HashCache(), new HashCache())).rejects.toThrow('503')
  })
})

describe('a retry keeps what is on screen', () => {
  it('a level that did not change stays the same object, so an exercise in progress is not rebuilt', async () => {
    const { f } = fetchers()
    const indexes = new HashCache<LevelIndex>()
    const units = new HashCache<UnitFile>()
    const before = (await loadLevelTolerant(entry, f, indexes, units)).content
    const again = (await loadLevelTolerant(entry, f, indexes, units)).content
    expect(again).not.toBe(before)
    expect(keepEqualLevels([before], [again])[0]).toBe(before)
  })

  it('a level whose units grew is replaced', async () => {
    const { f } = fetchers()
    const half: LevelFetchers = { ...f, unit: async (e, id) => (id === unitB.id ? Promise.reject(new Error('503')) : f.unit(e, id)) }
    const indexes = new HashCache<LevelIndex>()
    const units = new HashCache<UnitFile>()
    const before = (await loadLevelTolerant(entry, half, indexes, units)).content
    const whole = (await loadLevelTolerant(entry, f, indexes, units)).content
    expect(keepEqualLevels([before], [whole])[0]).toBe(whole)
  })
})

describe('levels that cannot be read', () => {
  const second: CatalogLevel = { ...entry, level: 'A2', title: 'A2' }
  const failing = (f: LevelFetchers, failure: ConstructorParameters<typeof ContentUnreadableError>[0]): LevelFetchers => ({
    ...f,
    unit: async (e, id) => {
      if (e.level === 'A2') throw new ContentUnreadableError(failure)
      return f.unit(e, id)
    },
  })

  it('reports the level by name and still loads the others', async () => {
    const { f } = fetchers()
    const out = await loadLevelsTolerant([entry, second], failing(f, { ok: false, reason: 'needs-newer-app', found: 3 }), new HashCache(), new HashCache())
    expect(out.loaded.map((l) => l.content.level)).toEqual(['A1'])
    expect(out.unreadable).toEqual([{ level: 'A2', reason: 'needs-newer-app' }])
  })

  it('tells damaged files from newer ones', async () => {
    const { f } = fetchers()
    const out = await loadLevelsTolerant([second], failing(f, { ok: false, reason: 'unreadable', message: 'x' }), new HashCache(), new HashCache())
    expect(out.unreadable).toEqual([{ level: 'A2', reason: 'unreadable' }])
  })

  it('one damaged unit, or one written for a newer app, leaves out only that unit and says why', async () => {
    const { f } = fetchers()
    const with1 = (failure: ConstructorParameters<typeof ContentUnreadableError>[0]): LevelFetchers => ({
      ...f,
      unit: async (e, id) => (id === unitB.id ? Promise.reject(new ContentUnreadableError(failure)) : f.unit(e, id)),
    })
    const damaged = await loadLevelsTolerant([entry], with1({ ok: false, reason: 'unreadable', message: 'x' }), new HashCache(), new HashCache())
    expect(damaged.unreadable).toEqual([])
    expect(damaged.loaded.map((l) => [l.content.units.map((u) => u.id), l.missing])).toEqual([[[unitA.id], [unitB.id]]])
    const newer = await loadLevelsTolerant([entry], with1({ ok: false, reason: 'needs-newer-app', found: 3 }), new HashCache(), new HashCache())
    expect(newer.unreadable).toEqual([])
    expect(newer.loaded.map((l) => [l.content.units.map((u) => u.id), l.gaps.map((g) => [g.id, g.reason])])).toEqual([[[unitA.id], [[unitB.id, 'newer-app']]]])
    expect(damaged.loaded[0]?.gaps.map((g) => g.reason)).toEqual(['damaged'])
  })

  it('a network failure is not "unreadable": the level is not named as damaged', async () => {
    const { f } = fetchers()
    const broken: LevelFetchers = { ...f, index: async () => { throw new Error('offline') } }
    const out = await loadLevelsTolerant([entry], broken, new HashCache(), new HashCache())
    expect(out.unreadable).toEqual([])
    expect(out.failed).toEqual(['offline'])
  })

  it('has its own state when every level is one this app cannot read', () => {
    expect(contentStateOf({ catalog: 'answered', levels: 'newer-app' })).toBe('newer-app')
    expect(contentStateOf({ catalog: 'answered', levels: 'unreadable' })).toBe('unreadable')
    // the catalog request itself: schema 3 and a damaged one are named, a network error is not
    expect(catalogAskOf(new TypeError('network'))).toBe('failed')
    expect(catalogAskOf((() => { try { contentOrThrow(readContent(CatalogSchema, { schemaVersion: 3, levels: [], placements: [] })) } catch (e) { return e } return null })())).toBe('newer-app')
    expect(catalogAskOf((() => { try { contentOrThrow(readContent(CatalogSchema, { schemaVersion: 2, levels: 'x' })) } catch (e) { return e } return null })())).toBe('unreadable')
    // a catalog of a newer schema is a newer app, never "unreachable"
    expect(contentStateOf({ catalog: 'newer-app', levels: 'pending' })).toBe('newer-app')
    expect(contentStateOf({ catalog: 'unreadable', levels: 'pending' })).toBe('unreadable')
    expect(contentStateOf({ catalog: 'failed', levels: 'pending' })).toBe('unreachable')
  })
})
