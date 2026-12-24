/** The hub reads the course from the files its own build wrote, for the questions of a reminder (planning#1504). */
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { buildContent } from '../../content-build/build.js'
import { readTree } from '../../content-build/read-tree.js'
import { CatalogSchema } from '../../shared/content/catalog.js'
import { courseReader } from '../course.js'
import type { ContentSource } from '../routes.js'

/** The published course exactly as the build writes it, served from memory. */
const built = buildContent(readTree(fileURLToPath(new URL('../../../content', import.meta.url))), new Date('2026-03-09T19:10:00.000Z'))
const files = new Map(built.files.map((f) => [f.path, f.content]))
const catalog = CatalogSchema.parse(JSON.parse(files.get('catalog.json') ?? ''))

function source(without: readonly string[] = [], counter: { reads: number } = { reads: 0 }): ContentSource {
  return {
    read: (path) => {
      counter.reads += 1
      const content = without.includes(path) ? undefined : files.get(path)
      return content === undefined ? null : Buffer.from(content, 'utf8')
    },
  }
}

describe('courseReader', () => {
  it('reads every level of a pair with every unit the catalog lists', () => {
    const warnings: string[] = []
    const levels = courseReader(source(), (m) => warnings.push(m))('it-de')
    const listed = catalog.levels.filter((l) => l.pair === 'it-de')
    expect(listed.length).toBeGreaterThan(0)
    expect(levels.map((l) => [l.id, l.level, l.to, l.units.map((u) => u.id)])).toEqual(listed.map((l) => [`it-de-${l.level.toLowerCase()}`, l.level, 'de', l.units.map((u) => u.id)]))
    expect(levels.every((l) => l.units.every((u) => u.lessons.length > 0))).toBe(true)
    expect(warnings).toEqual([])
  })

  it('has nothing for a pair the catalog does not list', () => {
    expect(courseReader(source(), () => undefined)('de-it')).toEqual([])
  })

  it('leaves out a unit it cannot read and says which, and keeps the rest', () => {
    const [level] = catalog.levels.filter((l) => l.pair === 'it-de')
    const lost = `it-de/${level?.level.toLowerCase()}/${level?.units[0]?.id}.json`
    const warnings: string[] = []
    const levels = courseReader(source([lost]), (m) => warnings.push(m))('it-de')
    expect(levels[0]?.units.map((u) => u.id)).toEqual(level?.units.slice(1).map((u) => u.id))
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toContain(lost)
  })

  it('is empty, and says so, when the content is not built', () => {
    const warnings: string[] = []
    expect(courseReader({ read: () => null }, (m) => warnings.push(m))('it-de')).toEqual([])
    expect(warnings).toHaveLength(1)
  })

  it('reads a pair once', () => {
    const counter = { reads: 0 }
    const course = courseReader(source([], counter), () => undefined)
    const first = course('it-de')
    const reads = counter.reads
    expect(course('it-de')).toBe(first)
    expect(counter.reads).toBe(reads)
  })
})
