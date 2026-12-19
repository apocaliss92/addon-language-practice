import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildCatalog, matrixGaps, type ContentInput } from '../build-catalog.js'
import { ContentModuleSchema } from '../../shared/content-schema.js'
import { notConfiguredGenerator, GenerationNotConfiguredError } from '../generation-hook.js'

const NOW = new Date('2026-01-01T00:00:00.000Z')
const root = join(import.meta.dirname, '..', '..', '..', 'content')
const read = (dir: string): ContentInput[] =>
  readdirSync(join(root, dir))
    .filter((f) => f.endsWith('.json'))
    .map((file) => ({ file: `${dir}/${file}`, json: JSON.parse(readFileSync(join(root, dir, file), 'utf8')) as unknown }))

const choice = { id: 'e1', type: 'choice', prompt: 'p', options: ['a', 'b'], answer: 0 }
const mod = (over: Record<string, unknown> = {}): ContentInput => ({
  file: 'modules/x.json',
  json: {
    schemaVersion: 1,
    id: 'en-it-a1',
    from: 'en',
    to: 'it',
    level: 'A1',
    title: 'T',
    version: '1.0.0',
    source: 'authored',
    units: [{ id: 'u1', title: 'U', lessons: [{ id: 'l1', title: 'L', skill: 'reading', topic: 'public', grammar: 'g', words: [{ id: 'w1', term: 'a', meaning: 'b' }], exercises: [choice] }] }],
    ...over,
  },
})

describe('buildCatalog', () => {
  it('lists each module with the exact byte size of the file it will serve', () => {
    const out = buildCatalog({ modules: [mod()], placements: [] }, NOW)
    expect(out.issues).toEqual([])
    const entry = out.catalog.modules[0]
    const file = out.files.find((f) => f.path === 'modules/en-it-a1.json')
    expect(entry?.bytes).toBeGreaterThan(0)
    expect(file).toBeDefined()
    expect(entry?.bytes).toBe(Buffer.byteLength(file?.content ?? '', 'utf8'))
    expect(entry).toMatchObject({ id: 'en-it-a1', units: 1, lessons: 1, words: 1, version: '1.0.0' })
  })

  it('reports an invalid module as an issue naming the file, and does not ship it', () => {
    const out = buildCatalog({ modules: [mod({ id: 'wrong' })], placements: [] }, NOW)
    expect(out.issues.join('\n')).toContain('modules/x.json')
    expect(out.catalog.modules).toEqual([])
  })

  it('refuses two modules with the same id', () => {
    const out = buildCatalog({ modules: [mod(), mod()], placements: [] }, NOW)
    expect(out.issues.join('\n')).toContain('duplicate module id en-it-a1')
  })

  it('is deterministic: the same input gives the same bytes', () => {
    const a = buildCatalog({ modules: [mod()], placements: [] }, NOW)
    const b = buildCatalog({ modules: [mod()], placements: [] }, NOW)
    expect(a.catalog).toEqual(b.catalog)
  })
})

describe('the shipped seed content', () => {
  const out = buildCatalog({ modules: read('modules'), placements: read('placement') }, NOW)

  it('validates with no issue', () => {
    expect(out.issues).toEqual([])
  })

  it('is the en to it pair at A1 and A2, two units each, six lessons in all', () => {
    expect(out.catalog.modules.map((m) => m.id)).toEqual(['en-it-a1', 'en-it-a2'])
    expect(out.catalog.modules.map((m) => m.units)).toEqual([2, 2])
    expect(out.catalog.modules.reduce((n, m) => n + m.lessons, 0)).toBe(6)
  })

  it('has a placement test with enough items at each level', () => {
    const placement = out.files.find((f) => f.path === 'placement/en-it.json')
    expect(placement).toBeDefined()
    const items = (JSON.parse(placement?.content ?? '{}') as { items: { level: string }[] }).items
    expect(items.filter((i) => i.level === 'A1').length).toBeGreaterThanOrEqual(4)
    expect(items.filter((i) => i.level === 'A2').length).toBeGreaterThanOrEqual(4)
  })

  it('every lesson fills a different variety cell and uses most exercise types', () => {
    const modules = out.files
      .filter((f) => f.path.startsWith('modules/'))
      .map((f) => ContentModuleSchema.parse(JSON.parse(f.content)))
    const cells = modules.flatMap((m) => m.units.flatMap((u) => u.lessons.map((l) => `${m.level}|${l.skill}|${l.topic}|${l.grammar}`)))
    expect(new Set(cells).size).toBe(cells.length)
    const types = new Set(modules.flatMap((m) => m.units.flatMap((u) => u.lessons.flatMap((l) => l.exercises.map((e) => e.type)))))
    expect([...types].sort()).toEqual(['choice', 'fill', 'listening', 'pronunciation', 'reorder', 'translate'])
  })
})

describe('matrixGaps', () => {
  it('lists the skill x topic cells a level does not cover yet', () => {
    const covered = [{ level: 'A1', skill: 'reading', topic: 'public', grammar: 'g' }] as const
    const gaps = matrixGaps(covered, 'A1')
    expect(gaps).toHaveLength(15)
    expect(gaps).not.toContainEqual({ skill: 'reading', topic: 'public' })
  })
})

describe('LLM generation hook', () => {
  it('is named and refuses to run until a generator is configured', async () => {
    await expect(
      notConfiguredGenerator.generate({ from: 'en', to: 'it', level: 'B1', cells: [] }),
    ).rejects.toBeInstanceOf(GenerationNotConfiguredError)
  })
})
