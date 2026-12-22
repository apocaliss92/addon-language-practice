/**
 * Items: the things a learner studies, each one a record of its own with an id that never moves.
 * `kind` is `word | phrase | idiom`; a word is a noun, a verb or another part of speech. What a noun or
 * a verb must carry depends on the language, so the schema accepts the fields and the language profile
 * (`shared/languages`) says which ones are required.
 */
import { z } from 'zod'
import { ContentIdSchema, ExampleSchema, LevelSchema, RegisterSchema, text } from './common.js'

export const GENDERS = ['masculine', 'feminine', 'neuter', 'common'] as const
export const GenderSchema = z.enum(GENDERS)
export type Gender = z.infer<typeof GenderSchema>

/** The equivalence of an idiom with one in the known language. */
export const EQUIVALENCES = ['same-image', 'different-image', 'none'] as const
export const EquivalenceSchema = z.enum(EQUIVALENCES)

/** Parts of speech that carry no extra fields. */
export const PLAIN_POS = ['adjective', 'adverb', 'pronoun', 'numeral', 'preposition', 'conjunction', 'interjection', 'other'] as const

const base = {
  id: ContentIdSchema,
  /** The lemma, in the learned language and without its article. */
  term: text,
  /** In the known language. */
  meaning: text,
  /** The CEFR level the item belongs to. */
  level: LevelSchema,
  topics: z.array(text).optional(),
  register: RegisterSchema.optional(),
  /** At least one, each with its translation. */
  examples: z.array(ExampleSchema).min(1),
  /** What the phone speaks when it differs from `term`. */
  speech: text.optional(),
  /** Tags of the contrasts the item is part of (`ae/ä`, `sein/haben`): what a lesson on a contrast looks for. */
  contrast: z.array(text).optional(),
  /** The case or preposition a word governs. */
  governs: text.optional(),
}

export const NounSchema = z.object({
  ...base,
  kind: z.literal('word'),
  pos: z.literal('noun'),
  /** Required when the language has genders; absent when it has none. */
  gender: GenderSchema.optional(),
  /** The plural form; `null` says the noun has none (explicitly); absent is "not written yet". */
  plural: z.union([text, z.null()]).optional(),
  /** A concrete noun a picture can show; the picture belongs to the sense id and is shared by every pair. */
  illustrable: z.boolean().optional(),
})

export const VerbSchema = z.object({
  ...base,
  kind: z.literal('word'),
  pos: z.literal('verb'),
  separable: z.boolean().optional(),
  auxiliary: text.optional(),
  participle: text.optional(),
  preterite: text.optional(),
})

export const PlainWordSchema = z.object({ ...base, kind: z.literal('word'), pos: z.enum(PLAIN_POS) })

export const WordItemSchema = z.discriminatedUnion('pos', [NounSchema, VerbSchema, PlainWordSchema])

export const PhraseSchema = z.object({ ...base, kind: z.literal('phrase') })

export const IdiomSchema = z
  .object({
    ...base,
    kind: z.literal('idiom'),
    /** Word for word, in the known language. */
    literal: text,
    /** The idiom in the known language, when one exists. */
    equivalent: text.optional(),
    equivalence: EquivalenceSchema,
    register: RegisterSchema,
    usage: text,
    examples: z.array(ExampleSchema).min(2),
    theme: text,
    origin: text.optional(),
  })
  .superRefine((idiom, ctx) => {
    if (idiom.equivalence === 'none' && idiom.equivalent !== undefined) ctx.addIssue({ code: 'custom', message: 'equivalence none, but an equivalent is written' })
    if (idiom.equivalence !== 'none' && idiom.equivalent === undefined) ctx.addIssue({ code: 'custom', message: 'an idiom with an equivalence needs its equivalent' })
  })

/** An item of a lesson: a word or a phrase. Idioms live in the idiom deck of the level. */
export const LessonItemSchema = z.discriminatedUnion('kind', [WordItemSchema, PhraseSchema])
export const ItemSchema = z.discriminatedUnion('kind', [WordItemSchema, PhraseSchema, IdiomSchema])

export type Noun = z.infer<typeof NounSchema>
export type Verb = z.infer<typeof VerbSchema>
export type LessonItem = z.infer<typeof LessonItemSchema>
export type Idiom = z.infer<typeof IdiomSchema>
export type Item = z.infer<typeof ItemSchema>

export const isNoun = (item: Item): item is Noun => item.kind === 'word' && item.pos === 'noun'
export const isVerb = (item: Item): item is Verb => item.kind === 'word' && item.pos === 'verb'
