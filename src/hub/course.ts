/**
 * The course as the hub reads it from its own built content: per pair the levels with their units, the shape the
 * phone holds once it has downloaded them. The reminder asks its questions from it.
 */
import { CatalogSchema, levelIdOf } from '../shared/content/catalog.js'
import type { LevelContent, UnitFile } from '../shared/content/lesson.js'
import { readContent, readUnit } from '../shared/content/read.js'
import type { ContentSource } from './routes.js'

export type CourseReader = (pair: string) => readonly LevelContent[]

function parsed(content: ContentSource, path: string): unknown {
  const bytes = content.read(path)
  if (bytes === null) return null
  try {
    const raw: unknown = JSON.parse(bytes.toString('utf8'))
    return raw
  } catch {
    return null
  }
}

/** Where the build writes a unit: `<pair>/<level>/<unit>.json`. */
export function unitPath(pair: string, level: string, unitId: string): string {
  return `${pair}/${level.toLowerCase()}/${unitId}.json`
}

/**
 * Reads a pair once and keeps it: the content of a running addon does not change. A unit that cannot be read is
 * left out and said; a level with no readable unit is left out; a pair the catalog does not list is empty.
 */
export function courseReader(content: ContentSource, warn: (message: string) => void): CourseReader {
  const kept = new Map<string, readonly LevelContent[]>()
  const read = (pair: string): readonly LevelContent[] => {
    const catalog = readContent(CatalogSchema, parsed(content, 'catalog.json'))
    if (!catalog.ok) {
      warn('the catalog cannot be read: a reminder asks no question')
      return []
    }
    const levels: LevelContent[] = []
    for (const entry of catalog.value.levels) {
      if (entry.pair !== pair) continue
      const units: UnitFile[] = []
      for (const unit of entry.units) {
        const path = unitPath(pair, entry.level, unit.id)
        const file = readUnit(parsed(content, path))
        if (file.ok) units.push(file.value)
        else warn(`${path} cannot be read: a reminder asks nothing from it`)
      }
      if (units.length > 0) levels.push({ id: levelIdOf(pair, entry.level), from: entry.from, to: entry.to, level: entry.level, title: entry.title, version: entry.version, units })
    }
    return levels
  }
  return (pair) => {
    const known = kept.get(pair)
    if (known !== undefined) return known
    const levels = read(pair)
    kept.set(pair, levels)
    return levels
  }
}
