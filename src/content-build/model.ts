/**
 * The parsed content of one pair, in reading order, with the lookups the checks share. Built from the
 * tree after every file went through its schema; a file that failed is simply absent from the model
 * (the schema finding already names it).
 */
import { z } from 'zod'
import { LEVELS, PairIdSchema, levelIndex, splitPair, type Language, type Level } from '../shared/content/common.js'
import type { Exercise } from '../shared/content/exercise.js'
import type { Item } from '../shared/content/item.js'
import { IdiomDeckSchema, LevelSourceSchema, PlacementTestSchema, UnitFileSchema, type IdiomDeck, type Lesson, type LevelSource, type PlacementTest, type UnitFile } from '../shared/content/lesson.js'
import { GrammarSpineSchema, type GrammarSpine } from '../shared/content/grammar.js'
import { IdsLockSchema, IdMapSchema, type IdMap, type IdsLock } from '../shared/content/catalog.js'
import { StorySchema, type Story } from '../shared/content/story.js'
import { error, type Finding } from './findings.js'
import type { PairTree, SourceFile } from './tree.js'

export interface LevelModel {
  readonly level: Level
  readonly index: LevelSource
  readonly indexFile: string
  readonly units: readonly { readonly file: string; readonly unit: UnitFile }[]
  readonly deck: { readonly file: string; readonly deck: IdiomDeck } | null
}

export interface StoryRef {
  readonly file: string
  readonly story: Story
}

export interface PairModel {
  readonly pair: string
  readonly from: Language
  readonly to: Language
  readonly lock: { readonly file: string; readonly lock: IdsLock } | null
  readonly idMap: { readonly file: string; readonly map: IdMap } | null
  readonly placement: { readonly file: string; readonly test: PlacementTest } | null
  /** The grammar spine, when the pair has one: every lesson then carries a tag of it. */
  readonly grammar: { readonly file: string; readonly spine: GrammarSpine } | null
  /** The stories, by their place in the course. */
  readonly stories: readonly StoryRef[]
  readonly levels: readonly LevelModel[]
  /** A `ids.lock.json` file exists (it may have failed its schema, which is reported once, on its own). */
  readonly lockPresent: boolean
  /**
   * A file of the pair failed its schema and is missing from this model. What only a complete model can say
   * (an id lost against the lock, an item that "does not exist", a listed unit with no file) is not said then:
   * the schema error is the one finding, the rest would be its echo.
   */
  readonly incomplete: boolean
  /** The ids of the units whose file failed its schema (from the file name), so they are not also "missing". */
  readonly failedUnits: ReadonlySet<string>
}

/** One lesson in reading order. `order` rises with the level, the unit and the lesson. */
export interface LessonRef {
  readonly level: Level
  readonly file: string
  readonly unit: UnitFile
  readonly lesson: Lesson
  readonly order: number
}

export interface ItemRef {
  readonly item: Item
  readonly file: string
  /** The reading order from which the item can be used. */
  readonly order: number
}

export interface ExerciseRef {
  readonly exercise: Exercise
  readonly file: string
  /** The lesson's reading order, or `null` for a placement item. */
  readonly order: number | null
  readonly level: Level
  /** The unit file's id, or `placement`. */
  readonly home: string
}

export const orderOf = (level: Level, unitIndex: number, lessonIndex: number): number => levelIndex(level) * 1_000_000 + unitIndex * 1000 + lessonIndex

export function lessonsOf(model: PairModel): readonly LessonRef[] {
  return model.levels.flatMap((l) =>
    l.units.flatMap(({ file, unit }, u) => unit.lessons.map((lesson, i) => ({ level: l.level, file, unit, lesson, order: orderOf(l.level, u, i) }))),
  )
}

export function itemsOf(model: PairModel): readonly ItemRef[] {
  const refs: ItemRef[] = []
  for (const ref of lessonsOf(model)) for (const item of ref.lesson.items) refs.push({ item, file: ref.file, order: ref.order })
  for (const l of model.levels) {
    if (l.deck !== null) for (const item of l.deck.deck.idioms) refs.push({ item, file: l.deck.file, order: orderOf(l.level, 0, 0) })
  }
  return refs
}

export function exercisesOf(model: PairModel): readonly ExerciseRef[] {
  const refs: ExerciseRef[] = lessonsOf(model).flatMap((ref) =>
    ref.lesson.exercises.map((exercise) => ({ exercise, file: ref.file, order: ref.order, level: ref.level, home: ref.unit.id })),
  )
  for (const entry of model.placement?.test.items ?? []) {
    refs.push({ exercise: entry.exercise, file: model.placement?.file ?? 'placement', order: null, level: entry.level, home: 'placement' })
  }
  return refs
}

function describeIssues(file: string, issues: readonly { path: PropertyKey[]; message: string }[]): Finding[] {
  return issues.slice(0, 6).map((i) => error('schema', file, `${i.path.map(String).join('.') || '(root)'}: ${i.message}`))
}

function parseFile<S extends z.ZodType>(schema: S, source: SourceFile, findings: Finding[]): z.infer<S> | null {
  const parsed = schema.safeParse(source.json)
  if (parsed.success) return parsed.data
  findings.push(...describeIssues(source.file, parsed.error.issues))
  return null
}

const LevelNameSchema = z.string().transform((name) => name.toUpperCase()).pipe(z.enum(LEVELS))

/** Reads every file of a pair through its schema. */
export function modelOf(tree: PairTree, findings: Finding[]): PairModel | null {
  const parts = splitPair(tree.pair)
  if (!PairIdSchema.safeParse(tree.pair).success || parts === null) {
    findings.push(error('schema', tree.pair, 'the directory name is not <from>-<to>'))
    return null
  }
  const lock = tree.lock === null ? null : parseFile(IdsLockSchema, tree.lock, findings)
  const map = tree.idMap === null ? null : parseFile(IdMapSchema, tree.idMap, findings)
  const placement = tree.placement === null ? null : parseFile(PlacementTestSchema, tree.placement, findings)
  const grammar = tree.grammar === undefined || tree.grammar === null ? null : parseFile(GrammarSpineSchema, tree.grammar, findings)
  const levels: LevelModel[] = []
  const failedUnits = new Set<string>()
  let incomplete = false
  for (const lt of tree.levels) {
    const level = LevelNameSchema.safeParse(lt.level)
    const index = parseFile(LevelSourceSchema, lt.index, findings)
    if (!level.success || index === null) {
      if (!level.success) findings.push(error('schema', lt.index.file, `the directory ${lt.level} is not a level`))
      incomplete = true
      continue
    }
    const units: { file: string; unit: UnitFile }[] = []
    for (const source of lt.units) {
      const unit = parseFile(UnitFileSchema, source, findings)
      if (unit !== null) units.push({ file: source.file, unit })
      else {
        failedUnits.add(source.file.replace(/^.*\//, '').replace(/\.json$/, ''))
        incomplete = true
      }
    }
    // The order of the units is the level index's, never the file names': what a lesson may rely on is what comes before it.
    const position = (file: string): number => {
      const at = index.units.findIndex((u) => u.id === file.replace(/^.*\//, '').replace(/\.json$/, ''))
      return at === -1 ? Number.MAX_SAFE_INTEGER : at
    }
    units.sort((a, b) => position(a.file) - position(b.file))
    const deck = lt.idioms === null ? null : parseFile(IdiomDeckSchema, lt.idioms, findings)
    if (lt.idioms !== null && deck === null) incomplete = true
    levels.push({ level: level.data, index, indexFile: lt.index.file, units, deck: deck === null || lt.idioms === null ? null : { file: lt.idioms.file, deck } })
  }
  levels.sort((a, b) => levelIndex(a.level) - levelIndex(b.level))
  const stories: StoryRef[] = []
  for (const source of tree.stories ?? []) {
    const story = parseFile(StorySchema, source, findings)
    if (story === null) incomplete = true
    else stories.push({ file: source.file, story })
  }
  const unitIds = levels.flatMap((l) => l.index.units.map((u) => u.id))
  stories.sort((a, b) => unitIds.indexOf(a.story.after) - unitIds.indexOf(b.story.after) || a.story.id.localeCompare(b.story.id))
  return {
    pair: tree.pair,
    from: parts.from,
    to: parts.to,
    lock: lock === null || tree.lock === null ? null : { file: tree.lock.file, lock },
    idMap: map === null || tree.idMap === null ? null : { file: tree.idMap.file, map },
    placement: placement === null || tree.placement === null ? null : { file: tree.placement.file, test: placement },
    grammar: grammar === null || tree.grammar === undefined || tree.grammar === null ? null : { file: tree.grammar.file, spine: grammar },
    stories,
    levels,
    lockPresent: tree.lock !== null,
    incomplete: incomplete || (tree.placement !== null && placement === null) || (tree.grammar !== undefined && tree.grammar !== null && grammar === null),
    failedUnits,
  }
}
