/**
 * Turns the authored files into what the hub serves: every file validated and serialised once, stamped
 * with its size and a hash, and listed in a catalog. Pure: the scripts read the tree and write the files.
 */
import { createHash } from 'node:crypto'
import { CONTENT_SCHEMA_VERSION, levelIndex, type Level } from '../shared/content/common.js'
import { CatalogSchema, type Catalog, type CatalogLevel } from '../shared/content/catalog.js'
import type { FileStamp, LessonHeader, LevelIndex } from '../shared/content/lesson.js'
import { error, hasErrors, type Finding } from './findings.js'
import { modelOf, type LevelModel, type PairModel } from './model.js'
import { builtStories } from './stories.js'
import type { ContentTree } from './tree.js'
import { validatePair } from './validate.js'

export interface OutputFile {
  /** Path under `dist/content/`. */
  readonly path: string
  readonly content: string
}

export interface BuiltContent {
  readonly catalog: Catalog
  /** Every level, unit, idiom and placement file, the id maps, then `catalog.json`. */
  readonly files: readonly OutputFile[]
  readonly findings: readonly Finding[]
  readonly models: readonly PairModel[]
  readonly failed: boolean
}

/**
 * One unit file is read whole by a phone: it stays under 110 kB of minified JSON, and the catalog the hub lists first
 * under 100 KB. A unit is never split to fit: a unit of B1 or B2 has 5 lessons of 15 items,
 * about 75 to 90 kB in B1 and more in B2. The phone keeps a unit as one file, and its store takes 1 MB a file.
 */
export const UNIT_MAX_BYTES = 110_000
export const CATALOG_MAX_BYTES = 100_000
/** One story, three chapters with their translation: well under a unit. */
export const STORY_MAX_BYTES = 40_000
/**
 * The list of the stories of a pair, read whole before any story opens: never more than one story may take.
 * Every story adds its words by lesson to it; past this the list is to be split by level, not trimmed.
 */
export const STORY_INDEX_MAX_BYTES = 40_000

/** The size limits, for the units of a catalog and the catalog itself. */
export function sizeFindings(catalog: Catalog): Finding[] {
  const findings: Finding[] = []
  for (const level of catalog.levels) {
    for (const unit of level.units) {
      if (unit.bytes > UNIT_MAX_BYTES) {
        findings.push(error('unit-size', `${level.pair}/${level.level.toLowerCase()}/${unit.id}.json`, `unit ${unit.id} is ${unit.bytes} bytes, over the ${UNIT_MAX_BYTES} bytes a unit may take; shorten its explanations or examples, a unit is not split`, [unit.id]))
      }
    }
  }
  for (const { pair, index, files } of catalog.stories) {
    if (index.bytes > STORY_INDEX_MAX_BYTES) findings.push(error('story-index-size', `${pair}/stories/index.json`, `the list of the stories is ${index.bytes} bytes, over the ${STORY_INDEX_MAX_BYTES} it may take`))
    for (const story of files) {
      if (story.bytes > STORY_MAX_BYTES) findings.push(error('story-size', `${pair}/stories/${story.id}.json`, `story ${story.id} is ${story.bytes} bytes, over the ${STORY_MAX_BYTES} it may take`, [story.id]))
    }
  }
  const bytes = Buffer.byteLength(JSON.stringify(catalog), 'utf8')
  if (bytes > CATALOG_MAX_BYTES) findings.push(error('catalog-size', 'catalog.json', `the catalog is ${bytes} bytes, over the ${CATALOG_MAX_BYTES} it may take`))
  return findings
}

export function stampOf(content: string): FileStamp {
  return { bytes: Buffer.byteLength(content, 'utf8'), hash: createHash('sha256').update(content).digest('hex').slice(0, 16) }
}

const dirOf = (pair: string, level: Level): string => `${pair}/${level.toLowerCase()}`

function builtLevel(pair: PairModel, level: LevelModel, files: OutputFile[]): CatalogLevel | null {
  const stamps = new Map<string, FileStamp>()
  const counts = new Map<string, { lessons: number; exercises: number; items: number }>()
  const headers = new Map<string, LessonHeader[]>()
  for (const { unit } of level.units) {
    const content = JSON.stringify(unit)
    stamps.set(unit.id, stampOf(content))
    files.push({ path: `${dirOf(pair.pair, level.level)}/${unit.id}.json`, content })
    const lessonHeaders = unit.lessons.map((l) => ({ id: l.id, title: l.title, canDo: l.canDo, topic: l.topic, grammar: l.grammar, ...(l.grammarTag === undefined ? {} : { grammarTag: l.grammarTag }), exercises: l.exercises.length, items: l.items.length }))
    headers.set(unit.id, lessonHeaders)
    counts.set(unit.id, {
      lessons: unit.lessons.length,
      exercises: unit.lessons.reduce((n, l) => n + l.exercises.length, 0),
      items: unit.lessons.reduce((n, l) => n + l.items.length, 0),
    })
  }
  const idioms = level.deck === null ? null : (() => {
    const content = JSON.stringify(level.deck.deck)
    files.push({ path: `${dirOf(pair.pair, level.level)}/idioms.json`, content })
    return { ...stampOf(content), count: level.deck.deck.idioms.length }
  })()

  const units: LevelIndex['units'] = level.index.units.flatMap((u) => {
    const stamp = stamps.get(u.id)
    return stamp === undefined ? [] : [{ id: u.id, title: u.title, ...stamp, lessons: headers.get(u.id) ?? [] }]
  })
  if (units.length === 0) return null
  const index: LevelIndex = { schemaVersion: CONTENT_SCHEMA_VERSION, pair: pair.pair, level: level.level, title: level.index.title, version: level.index.version, source: level.index.source, units, idioms }
  const content = JSON.stringify(index)
  files.push({ path: `${dirOf(pair.pair, level.level)}/index.json`, content })
  return {
    pair: pair.pair,
    from: pair.from,
    to: pair.to,
    level: level.level,
    title: level.index.title,
    version: level.index.version,
    index: stampOf(content),
    units: units.flatMap((u) => {
      const c = counts.get(u.id)
      return c === undefined ? [] : [{ id: u.id, bytes: u.bytes, hash: u.hash, ...c }]
    }),
    idioms,
  }
}

export function buildContent(tree: ContentTree, now: Date): BuiltContent {
  const findings: Finding[] = []
  const files: OutputFile[] = []
  const levels: CatalogLevel[] = []
  const placements: Catalog['placements'] = []
  const grammars: Catalog['grammars'] = []
  const stories: Catalog['stories'] = []
  const models: PairModel[] = []
  const seen = new Set<string>()

  for (const pairTree of tree.pairs) {
    const model = modelOf(pairTree, findings)
    if (model === null) continue
    if (seen.has(model.pair)) continue
    seen.add(model.pair)
    models.push(model)
    findings.push(...validatePair(model, pairTree))
    for (const level of model.levels) {
      const built = builtLevel(model, level, files)
      if (built !== null) levels.push(built)
    }
    if (model.placement !== null) {
      const content = JSON.stringify(model.placement.test)
      files.push({ path: `${model.pair}/placement.json`, content })
      placements.push({ pair: model.pair, ...stampOf(content) })
    }
    if (model.grammar !== null) {
      const content = JSON.stringify(model.grammar.spine)
      files.push({ path: `${model.pair}/grammar.json`, content })
      grammars.push({ pair: model.pair, ...stampOf(content) })
    }
    const told = builtStories(model, stampOf)
    if (told !== null) {
      files.push(...told.files)
      stories.push(told.catalog)
    }
    if (model.idMap !== null) files.push({ path: `${model.pair}/id-map.json`, content: JSON.stringify(model.idMap.map) })
  }

  levels.sort((a, b) => a.pair.localeCompare(b.pair) || levelIndex(a.level) - levelIndex(b.level))
  const catalog = CatalogSchema.parse({ schemaVersion: CONTENT_SCHEMA_VERSION, generatedAt: now.toISOString(), levels, placements, grammars, stories })
  files.push({ path: 'catalog.json', content: JSON.stringify(catalog) })
  findings.push(...sizeFindings(catalog))
  return { catalog, files, findings, models, failed: hasErrors(findings) }
}

export interface CoverageRow {
  readonly pair: string
  readonly level: Level
  readonly lessons: number
  readonly topics: Readonly<Record<string, number>>
  readonly skills: Readonly<Record<string, number>>
}

/** What each level covers: lessons per topic and exercises per skill. A report, not a check. */
export function coverageOf(models: readonly PairModel[]): readonly CoverageRow[] {
  return models.flatMap((m) =>
    m.levels.map((l) => {
      const topics: Record<string, number> = {}
      const skills: Record<string, number> = {}
      for (const { unit } of l.units) {
        for (const lesson of unit.lessons) {
          topics[lesson.topic] = (topics[lesson.topic] ?? 0) + 1
          for (const e of lesson.exercises) skills[e.skill] = (skills[e.skill] ?? 0) + 1
        }
      }
      return { pair: m.pair, level: l.level, lessons: Object.values(topics).reduce((a, b) => a + b, 0), topics, skills }
    }),
  )
}
