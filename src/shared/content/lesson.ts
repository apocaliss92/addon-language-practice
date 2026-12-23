/**
 * Lessons, units, level indexes, idiom decks and the placement test. A lesson is FIXED: no length choice,
 * no parts, no random draw. Its exercises run in the order written, a half-done lesson resumes at the next one.
 */
import { z } from 'zod'
import { CONTENT_SCHEMA_VERSION, ContentIdSchema, ExampleSchema, LevelSchema, PairIdSchema, LanguageSchema, SourceSchema, TopicSchema, text } from './common.js'
import { ExerciseSchema } from './exercise.js'
import { GrammarTagSchema } from './grammar.js'
import { IdiomSchema, LessonItemSchema } from './item.js'

export const LESSON_MIN_EXERCISES = 10
export const LESSON_MAX_EXERCISES = 14
export const LESSON_MIN_TYPES = 4

const schemaVersion = z.literal(CONTENT_SCHEMA_VERSION)

export const LessonSchema = z.strictObject({
  id: ContentIdSchema,
  title: text,
  /** What the learner can do afterwards, one sentence in the known language. */
  canDo: text,
  topic: TopicSchema,
  /** The grammar point, a tag in the known language. */
  grammar: text,
  /** The stable tag of the grammar point, from the pair's spine (`content/<pair>/grammar.json`). Optional to read, required to write when the pair has a spine. */
  grammarTag: GrammarTagSchema.optional(),
  intro: z.strictObject({ text, examples: z.array(ExampleSchema).min(2).max(4) }),
  items: z.array(LessonItemSchema),
  /** The size and the mix of a lesson are authoring rules (`lessonShapeProblems`), not part of the format: a phone that skips an exercise it cannot play still reads the lesson. */
  exercises: z.array(ExerciseSchema),
})
export type Lesson = z.infer<typeof LessonSchema>

/** What an author's lesson must satisfy to ship; the validator reports each as an error. Empty when the lesson is well shaped. */
export function lessonShapeProblems(lesson: Lesson): string[] {
  const problems: string[] = []
  const n = lesson.exercises.length
  if (n < LESSON_MIN_EXERCISES || n > LESSON_MAX_EXERCISES) problems.push(`a lesson has ${LESSON_MIN_EXERCISES} to ${LESSON_MAX_EXERCISES} exercises, this one has ${n}`)
  const types = new Set(lesson.exercises.map((e) => e.type))
  if (types.size < LESSON_MIN_TYPES) problems.push(`a lesson mixes at least ${LESSON_MIN_TYPES} exercise types, this one has ${types.size}`)
  return problems
}

/** Who checked a unit, when, and what they changed. A unit without it does not ship for it-de. */
export const ReviewSchema = z.strictObject({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  checker: text,
  fixed: z.number().int().min(0),
  dropped: z.number().int().min(0),
})
export type Review = z.infer<typeof ReviewSchema>

/** `content/<pair>/<level>/<unit>.json`. */
export const UnitFileSchema = z.strictObject({
  schemaVersion,
  pair: PairIdSchema,
  level: LevelSchema,
  id: ContentIdSchema,
  title: text,
  review: ReviewSchema.optional(),
  lessons: z.array(LessonSchema).min(1),
})
export type UnitFile = z.infer<typeof UnitFileSchema>

/** `content/<pair>/<level>/idioms.json`. */
export const IdiomDeckSchema = z.strictObject({ schemaVersion, pair: PairIdSchema, level: LevelSchema, idioms: z.array(IdiomSchema).min(1) })
export type IdiomDeck = z.infer<typeof IdiomDeckSchema>

/** `content/<pair>/<level>/index.json`, as authored: the units in order. The lesson headers are read from the unit files by the build. */
export const LevelSourceSchema = z.strictObject({
  schemaVersion,
  pair: PairIdSchema,
  level: LevelSchema,
  title: text,
  /** Semantic version of the level's content, bumped when it changes. */
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
  source: SourceSchema,
  units: z.array(z.strictObject({ id: ContentIdSchema, title: text })).min(1),
})
export type LevelSource = z.infer<typeof LevelSourceSchema>

export const LessonHeaderSchema = z.strictObject({
  id: ContentIdSchema,
  title: text,
  canDo: text,
  topic: TopicSchema,
  grammar: text,
  grammarTag: GrammarTagSchema.optional(),
  exercises: z.number().int().min(0),
  items: z.number().int().min(0),
})
export type LessonHeader = z.infer<typeof LessonHeaderSchema>

const Hash = z.string().regex(/^[0-9a-f]{16}$/)
export const FileStampSchema = z.strictObject({ bytes: z.number().int().min(0), hash: Hash })
export type FileStamp = z.infer<typeof FileStampSchema>

/** The index the hub serves: the path screen needs nothing else. */
export const LevelIndexSchema = LevelSourceSchema.omit({ units: true }).extend({
  units: z.array(z.strictObject({ id: ContentIdSchema, title: text, bytes: z.number().int().min(0), hash: Hash, lessons: z.array(LessonHeaderSchema) })).min(1),
  idioms: FileStampSchema.extend({ count: z.number().int().min(1) }).nullable(),
})
export type LevelIndex = z.infer<typeof LevelIndexSchema>

/** `content/<pair>/placement.json`. */
export const PlacementTestSchema = z.strictObject({
  schemaVersion,
  pair: PairIdSchema,
  items: z.array(z.strictObject({ level: LevelSchema, exercise: ExerciseSchema })).min(1),
})
export type PlacementTest = z.infer<typeof PlacementTestSchema>

/**
 * What the app holds of one level once it has read the index and its units: the shape the screens work on,
 * and what is kept on the phone so a level works offline.
 */
export const LevelContentSchema = z.strictObject({
  id: ContentIdSchema,
  from: LanguageSchema,
  to: LanguageSchema,
  level: LevelSchema,
  title: text,
  version: z.string(),
  units: z.array(UnitFileSchema).min(1),
})
export type LevelContent = z.infer<typeof LevelContentSchema>
