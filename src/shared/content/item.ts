/**
 * Items: the things a learner studies, each one a record of its own with an id that never moves.
 * `kind` is `word | phrase | idiom`; a word is a noun, a verb or another part of speech. What a noun or
 * a verb must carry depends on the language, so the schema accepts the fields and the language profile
 * (`shared/languages`) says which ones are required.
 */
import { z } from 'zod'
import { CaseSchema, ContentIdSchema, ExampleSchema, LevelSchema, RegisterSchema, text } from './common.js'

export const GENDERS = ['masculine', 'feminine', 'neuter', 'common'] as const
export const GenderSchema = z.enum(GENDERS)
export type Gender = z.infer<typeof GenderSchema>

/** The equivalence of an idiom with one in the known language. */
export const EQUIVALENCES = ['same-image', 'different-image', 'none'] as const
export const EquivalenceSchema = z.enum(EQUIVALENCES)

/** What a word governs: a case from the closed set the language profile declares, and optionally the preposition that takes it. */
export const GovernsSchema = z.strictObject({ case: CaseSchema, preposition: text.optional() })
export type Governs = z.infer<typeof GovernsSchema>

/** Parts of speech that carry no extra fields. */
export const PLAIN_POS = ['adverb', 'pronoun', 'numeral', 'preposition', 'conjunction', 'interjection', 'other'] as const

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
  /** The case, and the preposition, a word governs: never free text. */
  governs: GovernsSchema.optional(),
}

export const NounSchema = z
  .strictObject({
    ...base,
    kind: z.literal('word'),
    pos: z.literal('noun'),
    /** Required when the language has genders; absent when it has none, and for a noun that exists only in the plural. */
    gender: GenderSchema.optional(),
    /** A second gender that is just as right in the same sense (der/das Joghurt): both count in a gender exercise. */
    alsoGender: GenderSchema.optional(),
    /** The plural form; `null` says the noun has none (explicitly); absent is "not written yet". */
    plural: z.union([text, z.null()]).optional(),
    /** The noun exists only in the plural (Eltern, Leute): `term` IS the plural, there is no gender, no plural form. */
    pluralOnly: z.literal(true).optional(),
    /** The article as written, when the language's rule does not give it (`l'`, `lo`). */
    article: text.optional(),
    /** The genitive singular, for a noun whose genitive is not regular. */
    genitive: text.optional(),
    /** A concrete noun a picture can show; the picture belongs to the sense id and is shared by every pair. */
    illustrable: z.boolean().optional(),
  })
  .superRefine((noun, ctx) => {
    if (noun.alsoGender !== undefined && noun.gender === undefined) ctx.addIssue({ code: 'custom', message: 'alsoGender needs a gender' })
    if (noun.alsoGender !== undefined && noun.alsoGender === noun.gender) ctx.addIssue({ code: 'custom', message: 'alsoGender is the same as gender' })
    if (noun.pluralOnly === true && noun.plural !== undefined) ctx.addIssue({ code: 'custom', message: 'a plural-only noun has no plural form: its term is the plural' })
    if (noun.pluralOnly === true && noun.alsoGender !== undefined) ctx.addIssue({ code: 'custom', message: 'a plural-only noun has no second gender' })
    if (noun.pluralOnly === true && noun.genitive !== undefined) ctx.addIssue({ code: 'custom', message: 'a plural-only noun has no singular genitive' })
  })

export const VerbSchema = z.strictObject({
  ...base,
  kind: z.literal('word'),
  pos: z.literal('verb'),
  separable: z.boolean().optional(),
  /** The verb takes a reflexive pronoun (sich waschen, lavarsi). */
  reflexive: z.boolean().optional(),
  auxiliary: text.optional(),
  participle: text.optional(),
  preterite: text.optional(),
  /** The irregular present forms, by person (the persons are the language profile's); regular forms are not written. */
  present: z.record(text, text).optional(),
})

export const AdjectiveSchema = z.strictObject({
  ...base,
  kind: z.literal('word'),
  pos: z.literal('adjective'),
  comparative: text.optional(),
  superlative: text.optional(),
})

export const PlainWordSchema = z.strictObject({ ...base, kind: z.literal('word'), pos: z.enum(PLAIN_POS) })

export const WordItemSchema = z.discriminatedUnion('pos', [NounSchema, VerbSchema, AdjectiveSchema, PlainWordSchema])

export const PhraseSchema = z.strictObject({ ...base, kind: z.literal('phrase') })

export const IdiomSchema = z
  .strictObject({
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
export type Adjective = z.infer<typeof AdjectiveSchema>
export type Verb = z.infer<typeof VerbSchema>
export type LessonItem = z.infer<typeof LessonItemSchema>
export type Idiom = z.infer<typeof IdiomSchema>
export type Item = z.infer<typeof ItemSchema>

export const isNoun = (item: Item): item is Noun => item.kind === 'word' && item.pos === 'noun'
export const isVerb = (item: Item): item is Verb => item.kind === 'word' && item.pos === 'verb'

/** The genders a noun is right with: one, or two when the sense has two accepted genders. */
export function gendersOf(noun: Noun): readonly Gender[] {
  return [noun.gender, noun.alsoGender].filter((g): g is Gender => g !== undefined)
}
