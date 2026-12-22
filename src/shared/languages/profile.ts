/**
 * A language profile: everything the content schema, the validator and the answer checker need to know
 * about one learned language, in one place. Nothing in the schema or the app is written for one language;
 * a new language is a new profile.
 */
import type { Gender } from '../content/item.js'
import type { Language, Level } from '../content/common.js'

/** The three category colours a gender can take in the app's theme. */
export type GenderColour = 'categoryA' | 'categoryB' | 'categoryC'

export interface GenderEntry {
  readonly gender: Gender
  /** The article written for it; `null` when the language writes none (the gender label is shown instead). */
  readonly article: string | null
}

/** The fields of a verb, and the level from which the profile requires each; `null` = never required. */
export const VERB_FIELDS = ['separable', 'auxiliary', 'participle', 'preterite'] as const
export type VerbField = (typeof VERB_FIELDS)[number]

export interface LanguageProfile {
  readonly language: Language
  /** The genders of the language in the order they are listed; empty when nouns have none. */
  readonly genders: readonly GenderEntry[]
  /** Every noun carries its plural (or an explicit `null`). */
  readonly nounsNeedPlural: boolean
  readonly verbRequiredFrom: Readonly<Record<VerbField, Level | null>>
  /** Compares two spellings: what the answer checker treats as the same text. */
  readonly fold: (text: string) => string
  /** The language writes ä ö ü ß as ae oe ue ss: an accent can never be the point of an exercise. */
  readonly transliterates: boolean
  /** Nouns are written with a capital. */
  readonly capitalisedNouns: boolean
  /** How many closing letters of a word are its ending (a changed ending is another form, not a typo). */
  readonly endingLetters: number
  /** Function words whose change is another form and never a typo. */
  readonly caseWords: ReadonlySet<string>
  /** Longest example sentence, in words, per level. */
  readonly maxWords: Readonly<Record<Level, number>>
}

/** Lower-case, accents removed, every non-letter/digit run turned into one space. */
export function stripAccents(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

export const DEFAULT_MAX_WORDS: Readonly<Record<Level, number>> = { A1: 9, A2: 13, B1: 17, B2: 22, C1: 28, C2: 40 }
