/**
 * The shape of a content module, shared by the build script (validates what ships), the hub route
 * (serves it) and the app (parses what it downloaded before storing it). A module is fixed for the
 * user: it is authored or generated at build time, never edited on a node.
 *
 * Variety is a matrix: level x skill x topic x grammar point. Every lesson names its cell, and
 * `coverageOf` lists the cells a module fills so the build can report what is missing.
 */
import { z } from 'zod'

export const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const
export const LevelSchema = z.enum(LEVELS)
export type Level = z.infer<typeof LevelSchema>

export const SKILLS = ['reading', 'listening', 'writing', 'speaking'] as const
export const SkillSchema = z.enum(SKILLS)
export type Skill = z.infer<typeof SkillSchema>

/** The CEFR domains of use. */
export const TOPICS = ['personal', 'public', 'work', 'education'] as const
export const TopicSchema = z.enum(TOPICS)
export type Topic = z.infer<typeof TopicSchema>

/** The languages a module can be written for or in. */
export const LanguageSchema = z.enum(['it', 'en', 'de'])
export type Language = z.infer<typeof LanguageSchema>

export const EXERCISE_TYPES = ['choice', 'fill', 'translate', 'reorder', 'listening', 'pronunciation'] as const
export type ExerciseType = (typeof EXERCISE_TYPES)[number]

const text = z.string().trim().min(1)
const id = z.string().regex(/^[a-z0-9][a-z0-9-]*$/)

const ChoiceSchema = z
  .object({
    id,
    type: z.literal('choice'),
    prompt: text,
    options: z.array(text).min(2).max(6),
    answer: z.number().int().min(0),
  })
  .superRefine((e, ctx) => {
    if (e.answer >= e.options.length) ctx.addIssue({ code: 'custom', message: 'answer is not an option index' })
    if (new Set(e.options).size !== e.options.length) ctx.addIssue({ code: 'custom', message: 'duplicate options' })
  })

const FillSchema = z.object({
  id,
  type: z.literal('fill'),
  /** The sentence with one `___` blank. */
  prompt: text.refine((p) => p.includes('___'), 'a fill-in prompt needs a ___ blank'),
  answers: z.array(text).min(1),
})

const TranslateSchema = z.object({
  id,
  type: z.literal('translate'),
  /** Text in the known language. */
  prompt: text,
  /** Accepted translations in the learned language. */
  answers: z.array(text).min(1),
})

const ReorderSchema = z
  .object({
    id,
    type: z.literal('reorder'),
    /** The meaning in the known language. */
    prompt: text,
    /** The words, shuffled. */
    words: z.array(text).min(2),
    /** The words in the right order. */
    answer: z.array(text).min(2),
  })
  .superRefine((e, ctx) => {
    const sorted = (a: readonly string[]): string => [...a].sort().join('\u0000')
    if (sorted(e.words) !== sorted(e.answer)) ctx.addIssue({ code: 'custom', message: 'words are not the answer in some order' })
  })

const ListeningSchema = z.object({
  id,
  type: z.literal('listening'),
  /** Learned-language text the device speaks (and the app shows when it cannot speak). */
  spoken: text,
  /** Accepted transcriptions. */
  answers: z.array(text).min(1),
})

const PronunciationSchema = z.object({
  id,
  type: z.literal('pronunciation'),
  phrase: text,
  meaning: text,
})

export const ExerciseSchema = z.union([
  ChoiceSchema,
  FillSchema,
  TranslateSchema,
  ReorderSchema,
  ListeningSchema,
  PronunciationSchema,
])
export type Exercise = z.infer<typeof ExerciseSchema>

export const WordSchema = z.object({
  id,
  term: text,
  meaning: text,
  example: text.optional(),
})
export type Word = z.infer<typeof WordSchema>

export const LessonSchema = z.object({
  id,
  title: text,
  skill: SkillSchema,
  topic: TopicSchema,
  /** The grammar point the lesson practises, in the known language. */
  grammar: text,
  words: z.array(WordSchema),
  exercises: z.array(ExerciseSchema).min(1),
})
export type Lesson = z.infer<typeof LessonSchema>

export const UnitSchema = z.object({
  id,
  title: text,
  lessons: z.array(LessonSchema).min(1),
})
export type Unit = z.infer<typeof UnitSchema>

export const ModuleSourceSchema = z.enum(['authored', 'generated'])

export const ContentModuleSchema = z
  .object({
    schemaVersion: z.literal(1),
    id: z.string(),
    /** The language the learner knows: prompts and explanations are in it. */
    from: LanguageSchema,
    /** The language being learned. */
    to: LanguageSchema,
    level: LevelSchema,
    title: text,
    /** Semantic version of the content, bumped when the module changes. */
    version: z.string().regex(/^\d+\.\d+\.\d+$/),
    source: ModuleSourceSchema,
    units: z.array(UnitSchema).min(1),
  })
  .superRefine((m, ctx) => {
    if (m.from === m.to) ctx.addIssue({ code: 'custom', message: 'from and to are the same language' })
    if (m.id !== `${m.from}-${m.to}-${m.level.toLowerCase()}`) {
      ctx.addIssue({ code: 'custom', message: `id must be ${m.from}-${m.to}-${m.level.toLowerCase()}` })
    }
    const seen = new Set<string>()
    for (const unit of m.units) {
      for (const lesson of unit.lessons) {
        for (const exercise of lesson.exercises) {
          if (seen.has(exercise.id)) ctx.addIssue({ code: 'custom', message: `duplicate exercise id ${exercise.id}` })
          seen.add(exercise.id)
        }
      }
    }
  })
export type ContentModule = z.infer<typeof ContentModuleSchema>

export const PlacementTestSchema = z.object({
  schemaVersion: z.literal(1),
  id: z.string(),
  from: LanguageSchema,
  to: LanguageSchema,
  items: z.array(z.object({ level: LevelSchema, exercise: ExerciseSchema })).min(1),
})
export type PlacementTest = z.infer<typeof PlacementTestSchema>

/** One cell of the variety matrix a lesson fills. */
export interface CoverageCell {
  readonly level: Level
  readonly skill: Skill
  readonly topic: Topic
  readonly grammar: string
}

export function coverageOf(module: ContentModule): readonly CoverageCell[] {
  return module.units.flatMap((unit) =>
    unit.lessons.map((lesson) => ({
      level: module.level,
      skill: lesson.skill,
      topic: lesson.topic,
      grammar: lesson.grammar,
    })),
  )
}

export interface ModuleStats {
  readonly units: number
  readonly lessons: number
  readonly exercises: number
  readonly words: number
}

export function moduleStats(module: ContentModule): ModuleStats {
  const lessons = module.units.flatMap((u) => u.lessons)
  return {
    units: module.units.length,
    lessons: lessons.length,
    exercises: lessons.reduce((n, l) => n + l.exercises.length, 0),
    words: lessons.reduce((n, l) => n + l.words.length, 0),
  }
}

/** One entry of the catalog the hub serves: what the Downloads screen lists, with the size known up front. */
export const CatalogModuleSchema = z.object({
  id: z.string(),
  from: LanguageSchema,
  to: LanguageSchema,
  level: LevelSchema,
  title: text,
  version: z.string(),
  units: z.number().int(),
  lessons: z.number().int(),
  words: z.number().int(),
  /** Bytes of the module file as the hub serves it. */
  bytes: z.number().int().nonnegative(),
})
export type CatalogModule = z.infer<typeof CatalogModuleSchema>

export const CatalogSchema = z.object({
  generatedAt: z.string(),
  modules: z.array(CatalogModuleSchema),
  placements: z.array(z.object({ id: z.string(), from: LanguageSchema, to: LanguageSchema, bytes: z.number().int().nonnegative() })),
})
export type Catalog = z.infer<typeof CatalogSchema>
