import { describe, expect, it } from 'vitest'
import { buildContent, coverageOf, stampOf } from '../build.js'
import { CatalogSchema } from '../../shared/content/catalog.js'
import { LevelIndexSchema, UnitFileSchema } from '../../shared/content/lesson.js'
import { sampleTree, sampleUnit } from '../../shared/content/__tests__/sample.js'
import type { ContentTree } from '../tree.js'

const NOW = new Date('2026-12-22T00:00:00.000Z')

describe('buildContent', () => {
  const out = buildContent(sampleTree(), NOW)
  const file = (path: string): string => out.files.find((f) => f.path === path)?.content ?? ''

  it('writes an index, a file per unit, the idiom deck, the placement test and the catalog', () => {
    expect(out.files.map((f) => f.path).toSorted()).toEqual(['catalog.json', 'it-de/a1/idioms.json', 'it-de/a1/index.json', 'it-de/a1/tiere.json', 'it-de/placement.json'])
  })

  it('lists in the catalog the exact bytes and hash of each file it serves', () => {
    const catalog = CatalogSchema.parse(JSON.parse(file('catalog.json')))
    const level = catalog.levels[0]
    const unit = level?.units[0]
    expect(unit).toMatchObject({ id: 'tiere', lessons: 1, exercises: 11, items: 3, ...stampOf(file('it-de/a1/tiere.json')) })
    expect(level?.index).toEqual(stampOf(file('it-de/a1/index.json')))
    expect(level?.idioms).toEqual({ ...stampOf(file('it-de/a1/idioms.json')), count: 1 })
    expect(catalog.placements[0]).toEqual({ pair: 'it-de', ...stampOf(file('it-de/placement.json')) })
  })

  it('changes a unit hash when one character of the unit changes, and not otherwise', () => {
    const again = buildContent(sampleTree(), NOW)
    expect(again.catalog.levels[0]?.units[0]?.hash).toBe(out.catalog.levels[0]?.units[0]?.hash)
    const unit = sampleUnit()
    const lesson = unit.lessons[0]
    if (lesson === undefined) throw new Error('lesson')
    const edited: ContentTree = {
      pairs: sampleTree().pairs.map((p) => ({ ...p, levels: p.levels.map((l) => ({ ...l, units: [{ file: 'it-de/a1/tiere.json', json: { ...unit, lessons: [{ ...lesson, title: 'Hund und Katzen' }] } }] })) })),
    }
    expect(buildContent(edited, NOW).catalog.levels[0]?.units[0]?.hash).not.toBe(out.catalog.levels[0]?.units[0]?.hash)
  })

  it('serves an index that carries the lesson headers, so the path needs no unit file', () => {
    const index = LevelIndexSchema.parse(JSON.parse(file('it-de/a1/index.json')))
    expect(index.units[0]?.lessons[0]).toEqual({ id: 'hund-und-katze', title: 'Hund und Katze', canDo: 'Posso nominare due animali.', topic: 'personal', grammar: 'articolo determinativo', exercises: 11, items: 3 })
    expect(index.units[0]?.hash).toBe(out.catalog.levels[0]?.units[0]?.hash)
  })

  it('serves a unit file that parses as a unit', () => {
    expect(UnitFileSchema.safeParse(JSON.parse(file('it-de/a1/tiere.json'))).success).toBe(true)
  })

  it('is deterministic: the same input gives the same bytes', () => {
    expect(buildContent(sampleTree(), NOW).files).toEqual(out.files)
  })

  it('reports an unreadable file as a failure naming it, and ships no unit from it', () => {
    const broken: ContentTree = { pairs: sampleTree().pairs.map((p) => ({ ...p, levels: p.levels.map((l) => ({ ...l, units: [{ file: 'it-de/a1/tiere.json', json: { nope: true } }] })) })) }
    const bad = buildContent(broken, NOW)
    expect(bad.failed).toBe(true)
    expect(bad.findings.some((f) => f.code === 'schema' && f.file === 'it-de/a1/tiere.json')).toBe(true)
    expect(bad.files.some((f) => f.path === 'it-de/a1/tiere.json')).toBe(false)
  })

  it('reports lessons per topic and exercises per skill', () => {
    expect(coverageOf(out.models)[0]).toMatchObject({ pair: 'it-de', level: 'A1', lessons: 1, topics: { personal: 1 }, skills: { reading: 3, writing: 5, listening: 2, speaking: 1 } })
  })

  it('keeps a 70-unit course catalog far under 100 KB', () => {
    const unit = out.catalog.levels[0]?.units[0]
    if (unit === undefined) throw new Error('unit')
    const level = out.catalog.levels[0]
    if (level === undefined) throw new Error('level')
    const many = { ...out.catalog, levels: Array.from({ length: 12 }, () => ({ ...level, units: Array.from({ length: 6 }, (_, i) => ({ ...unit, id: `unit-${i + 10}-greetings-and-farewells` })) })) }
    expect(Buffer.byteLength(JSON.stringify(many), 'utf8')).toBeLessThan(100_000)
  })
})
