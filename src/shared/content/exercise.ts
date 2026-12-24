/**
 * Exercises, as a discriminated union on `type`. Every exercise names the items it tests (so a wrong
 * answer can feed review), the skill and the activity it belongs to, and carries an explanation in the
 * known language. Typed answers are judged by `answer-check` with the rules written on the exercise.
 */
import { z } from 'zod'
import { ActivitySchema, ContentIdSchema, SkillSchema, text } from './common.js'
import { stripAccents } from '../languages/profile.js'
import { GrammarTagSchema } from './grammar.js'
import { GenderSchema } from './item.js'

export const BLANK = '___'

const common = {
  id: ContentIdSchema,
  /** The ids of the items it tests. Placement and extra lessons may leave it empty; a lesson may not. */
  items: z.array(ContentIdSchema),
  skill: SkillSchema,
  activity: ActivitySchema,
  /** Shown after the answer, in the known language. */
  explanation: text,
  /** Other forms that are right words but not the answer to this prompt: a typo that lands on one is wrong, never "almost". */
  others: z.array(text).optional(),
  /** The point of the exercise is an accent (e / è): a missing or wrong accent is wrong. */
  strictAccents: z.boolean().optional(),
  /** Spellings that fold to an accepted answer but are another word (Masse for Maße): wrong. */
  distinct: z.array(text).optional(),
  /** The grammar point this exercise recycles, when it is not its lesson's own (a tag of the pair's spine). */
  grammarTag: GrammarTagSchema.optional(),
  /** What the phone speaks when it differs from the visible text. */
  speech: text.optional(),
  /** The prompt in the known language, written smaller under it. */
  gloss: text.optional(),
}

const options = z.array(text).min(2).max(6)

function checkOptions(e: { readonly options: readonly string[]; readonly answer: number }, ctx: z.RefinementCtx): void {
  if (e.answer >= e.options.length) ctx.addIssue({ code: 'custom', message: 'answer is not an option index' })
  if (new Set(e.options).size !== e.options.length) ctx.addIssue({ code: 'custom', message: 'duplicate options' })
}

/**
 * The language the options of a choice are written in: the learned one, the known one, or neither (digits, a
 * formula, a spelt-out sound). It decides whether the right option can be read aloud after the answer.
 */
export const OPTION_LANGUAGES = ['learned', 'known', 'neither'] as const
export const OptionLanguageSchema = z.enum(OPTION_LANGUAGES)
export type OptionLanguage = z.infer<typeof OptionLanguageSchema>

export const ChoiceSchema = z
  .strictObject({
    ...common,
    type: z.literal('choice'),
    prompt: text,
    /** Optional so a bundle written before the field still loads; the validator asks for it on every choice. */
    optionsIn: OptionLanguageSchema.optional(),
    options,
    answer: z.number().int().min(0),
  })
  .superRefine(checkOptions)

export const FillSchema = z.strictObject({
  ...common,
  type: z.literal('fill'),
  /** The sentence with one `___` blank. */
  prompt: text.refine((p) => p.split(BLANK).length === 2, 'a fill-in prompt needs exactly one ___ blank'),
  answers: z.array(text).min(1),
  /** The complete correct sentence. */
  full: text,
})

export const TranslateSchema = z.strictObject({
  ...common,
  type: z.literal('translate'),
  /** Text in the known language. */
  prompt: text,
  /** Accepted translations in the learned language. */
  answers: z.array(text).min(1),
  /** The translation shown as the right answer. */
  full: text,
})

export const ReorderSchema = z
  .strictObject({
    ...common,
    type: z.literal('reorder'),
    /** The meaning in the known language. */
    prompt: text,
    /** The words, shuffled. */
    words: z.array(text).min(2),
    /** The words in the right order. */
    answer: z.array(text).min(2),
    /**
     * Other correct orders, each a sequence of the SAME tiles as `words` (a tile can hold several words:
     * "Der Hund"). The player compares tile by tile without case or accents, so a second order may write
     * its first tile with a capital the answer does not have (Ich gehe heute / Heute gehe ich).
     */
    orders: z.array(z.array(text).min(2)).optional(),
  })
  .superRefine((e, ctx) => {
    const sorted = (a: readonly string[], fold: (t: string) => string): string => a.map(fold).toSorted().join('\u0000')
    const same = (t: string): string => t
    if (sorted(e.words, same) !== sorted(e.answer, same)) ctx.addIssue({ code: 'custom', message: 'words are not the answer in some order' })
    for (const order of e.orders ?? []) {
      if (sorted(order, stripAccents) !== sorted(e.answer, stripAccents)) ctx.addIssue({ code: 'custom', message: `the order "${order.join(' ')}" does not use the same tiles as the answer` })
    }
  })

/** Hear a sentence, pick what it means. */
export const ListeningSchema = z
  .strictObject({ ...common, type: z.literal('listening'), spoken: text, options, answer: z.number().int().min(0) })
  .superRefine(checkOptions)

export const PronunciationSchema = z.strictObject({ ...common, type: z.literal('pronunciation'), phrase: text, meaning: text })

export const MatchSchema = z
  .strictObject({
    ...common,
    type: z.literal('match'),
    /** Left in the learned language, right in the known one; the pair at the same index belongs together. */
    pairs: z.array(z.strictObject({ left: text, right: text })).min(3).max(6),
  })
  .superRefine((e, ctx) => {
    if (new Set(e.pairs.map((p) => p.left)).size !== e.pairs.length) ctx.addIssue({ code: 'custom', message: 'duplicate left side' })
    if (new Set(e.pairs.map((p) => p.right)).size !== e.pairs.length) ctx.addIssue({ code: 'custom', message: 'duplicate right side' })
  })

/** Pick the gender of a noun; the choices are the genders of the learned language. */
export const GenderExerciseSchema = z
  .strictObject({
    ...common,
    type: z.literal('gender'),
    noun: text,
    answer: GenderSchema,
    /** The noun's second accepted gender (der/das Joghurt): picking it is right too. */
    alsoAnswer: GenderSchema.optional(),
  })
  .superRefine((e, ctx) => {
    if (e.alsoAnswer === e.answer) ctx.addIssue({ code: 'custom', message: 'alsoAnswer is the same as answer' })
  })

/** Hear a sentence, write it. */
export const DictationSchema = z.strictObject({ ...common, type: z.literal('dictation'), spoken: text, answers: z.array(text).min(1) })

export const IdiomMeaningSchema = z
  .strictObject({ ...common, type: z.literal('idiom-meaning'), idiom: text, options, answer: z.number().int().min(0) })
  .superRefine(checkOptions)

export const IdiomCompleteSchema = z.strictObject({
  ...common,
  type: z.literal('idiom-complete'),
  prompt: text.refine((p) => p.split(BLANK).length === 2, 'an idiom prompt needs exactly one ___ blank'),
  answers: z.array(text).min(1),
  full: text,
})

export const ReadingSchema = z.strictObject({
  ...common,
  type: z.literal('reading'),
  /** The passage, in the learned language. */
  passage: text,
  questions: z
    .array(
      z
        .strictObject({ prompt: text, options, answer: z.number().int().min(0) })
        .superRefine(checkOptions),
    )
    .min(1)
    .max(4),
})

export const ExerciseSchema = z.discriminatedUnion('type', [
  ChoiceSchema,
  FillSchema,
  TranslateSchema,
  ReorderSchema,
  ListeningSchema,
  PronunciationSchema,
  MatchSchema,
  GenderExerciseSchema,
  DictationSchema,
  IdiomMeaningSchema,
  IdiomCompleteSchema,
  ReadingSchema,
])
export type Exercise = z.infer<typeof ExerciseSchema>
export type ExerciseType = Exercise['type']

export const EXERCISE_TYPES = [
  'choice', 'fill', 'translate', 'reorder', 'listening', 'pronunciation', 'match', 'gender', 'dictation', 'idiom-meaning', 'idiom-complete', 'reading',
] as const satisfies readonly ExerciseType[]

/** The accepted answers of a typed exercise, or null when the exercise is not typed. */
export function typedAnswers(exercise: Exercise): readonly string[] | null {
  switch (exercise.type) {
    case 'fill':
    case 'translate':
    case 'dictation':
    case 'idiom-complete':
      return exercise.answers
    default:
      return null
  }
}
