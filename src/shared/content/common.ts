/**
 * The vocabulary every part of the content schema shares: levels, languages, the six activities a
 * learner can switch on or off, and the id format. Nothing here is specific to one language.
 */
import { z } from 'zod'

export const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const
export const LevelSchema = z.enum(LEVELS)
export type Level = z.infer<typeof LevelSchema>

/** The languages a course can be written for or in. Each one has a profile in `shared/languages`. */
export const LANGUAGES = ['it', 'en', 'de', 'nl'] as const
export const LanguageSchema = z.enum(LANGUAGES)
export type Language = z.infer<typeof LanguageSchema>

export const SKILLS = ['reading', 'listening', 'writing', 'speaking'] as const
export const SkillSchema = z.enum(SKILLS)
export type Skill = z.infer<typeof SkillSchema>

/** The CEFR domains of use. */
export const TOPICS = ['personal', 'public', 'work', 'education'] as const
export const TopicSchema = z.enum(TOPICS)
export type Topic = z.infer<typeof TopicSchema>

/**
 * What the learner can put into the daily mix. One lesson exercise belongs to exactly one; `sentences` are made by the
 * app (`shared/sentences`) and no lesson holds them. A new activity goes LAST: a stored choice says how many existed
 * when it was made (`activitiesFrom` in `progress.ts`), and is on for who chose before it.
 */
export const ACTIVITIES = ['cards', 'listening', 'writing', 'speaking', 'idioms', 'reading', 'sentences'] as const
export const ActivitySchema = z.enum(ACTIVITIES)
export type ActivityId = z.infer<typeof ActivitySchema>

export function isActivity(value: string): value is ActivityId {
  return ACTIVITIES.some((id) => id === value)
}

/** The cases a word can govern. Which of them a language has is declared by its profile (`shared/languages`). */
export const CASES = ['nominative', 'accusative', 'dative', 'genitive'] as const
export const CaseSchema = z.enum(CASES)
export type Case = z.infer<typeof CaseSchema>

export const REGISTERS = ['neutral', 'colloquial', 'formal', 'regional'] as const
export const RegisterSchema = z.enum(REGISTERS)

export const SOURCES = ['authored', 'generated'] as const
export const SourceSchema = z.enum(SOURCES)

export const CONTENT_SCHEMA_VERSION = 2

export const text = z.string().trim().min(1)

/** An id names a thing, not its position: `hund`, `bank-geld`, a lesson slug. Lower-case ASCII and hyphens. */
export const ContentIdSchema = z.string().regex(/^[a-z0-9][a-z0-9-]*$/)

/** `<from>-<to>`, two supported languages. */
export const PairIdSchema = z.string().refine((pair) => {
  const [from, to, extra] = pair.split('-')
  return extra === undefined && LanguageSchema.safeParse(from).success && LanguageSchema.safeParse(to).success && from !== to
}, 'a pair is <from>-<to>, two different languages')

export function splitPair(pair: string): { readonly from: Language; readonly to: Language } | null {
  const [from, to] = pair.split('-')
  const f = LanguageSchema.safeParse(from)
  const t = LanguageSchema.safeParse(to)
  return f.success && t.success ? { from: f.data, to: t.data } : null
}

export const levelIndex = (level: Level): number => LEVELS.indexOf(level)

/** A sentence with its translation into the known language. */
export const ExampleSchema = z.strictObject({ text, translation: text })
export type Example = z.infer<typeof ExampleSchema>
