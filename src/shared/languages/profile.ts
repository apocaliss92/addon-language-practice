/**
 * A language profile: everything the content schema, the validator and the answer checker need to know
 * about one learned language, in one place. Nothing in the schema or the app is written for one language;
 * a new language is a new profile.
 */
import type { Gender } from '../content/item.js'
import type { Case, Language, Level } from '../content/common.js'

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

/**
 * Writes the reflexive pronoun of a verb lemma the way the language joins it. A lemma that already carries the
 * pronoun comes back unchanged.
 */
export type ReflexiveRule = (lemma: string) => string

/** A pronoun written before the lemma, as its own word (German sich, Dutch zich). */
export function pronounBefore(pronoun: string): ReflexiveRule {
  const prefix = `${pronoun} `
  return (lemma) => (lemma.startsWith(prefix) ? lemma : `${prefix}${lemma}`)
}

export interface LanguageProfile {
  readonly language: Language
  /** The BCP 47 tag the phone's voice and speech recognition are asked in (`de-DE`). */
  readonly speechTag: string
  /** The genders of the language in the order they are listed; empty when nouns have none. */
  readonly genders: readonly GenderEntry[]
  /** Every noun carries its plural (or an explicit `null`). */
  readonly nounsNeedPlural: boolean
  readonly verbRequiredFrom: Readonly<Record<VerbField, Level | null>>
  /** Compares two spellings: what the answer checker treats as the same text. */
  readonly fold: (text: string) => string
  /** The language writes ä ö ü ß as ae oe ue ss: an accent can never be the point of an exercise. */
  readonly transliterates: boolean
  /** The article of every plural (`die`); `null` when it depends on the noun (Italian i/gli/le) or there is none. */
  readonly pluralArticle: string | null
  /**
   * Every article a noun can be shown with, `l'` included: what the `article` override of a noun may name.
   * Empty when the language writes no articles.
   */
  readonly articleForms: ReadonlySet<string>
  /** The article written before a noun of this gender and spelling (Italian: il, lo, l', la); `null` when there is none. */
  readonly articleFor: (term: string, gender: Gender) => string | null
  /** How a reflexive verb is written with its pronoun; `null` when the language has none to write (English). */
  readonly reflexive: ReflexiveRule | null
  /** The cases a word can govern here, a closed set; empty when the language has none to teach. */
  readonly cases: readonly Case[]
  /** The persons of a verb's present, in order; the keys `present` may carry. */
  readonly persons: readonly string[]
  /**
   * An apostrophe is dropped with no space (German geht's = gehts, typographic ’ included). Where it is false
   * the apostrophe separates words, as before: English "we're" is not "were", Italian "l'acqua" is "l acqua".
   */
  readonly joinsApostrophe: boolean
  /** Nouns are written with a capital. */
  readonly capitalisedNouns: boolean
  /** How many closing letters of a word are its ending (a changed ending is another form, not a typo). */
  readonly endingLetters: number
  /** Function words whose change is another form and never a typo. */
  readonly caseWords: ReadonlySet<string>
  /**
   * The words that turn a sentence around (German nicht, kein, nie): a heard sentence with one the target lacks is
   * another sentence, never a complete try. Folded spellings; a trailing `*` is a stem (`kein*` = keine, keinen...).
   */
  readonly negations: readonly string[]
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

/** The article of a gender as the profile lists it, for a language whose article does not depend on the spelling. */
export function plainArticle(genders: readonly GenderEntry[]): (term: string, gender: Gender) => string | null {
  return (_term, gender) => genders.find((g) => g.gender === gender)?.article ?? null
}

/** The text with its apostrophes dropped (` ' ` and `’`, no space left behind). */
export const dropApostrophes = (text: string): string => text.replace(/['\u2019]/g, '')
