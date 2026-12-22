import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { IdiomDeckSchema, LevelIndexSchema, UnitFileSchema, type CatalogLevel, type IdiomDeck, type LevelIndex, type UnitFile } from '../../../shared/content-schema.js'
import { HashCache, contentStateOf, loadIdioms, loadLevel, type LevelFetchers } from '../level-loader.js'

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
