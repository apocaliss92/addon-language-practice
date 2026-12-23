import type { Language } from '../content/common.js'
import type { Gender, Item, Noun } from '../content/item.js'
import { DUTCH, ENGLISH, GERMAN, ITALIAN } from './profiles.js'
import type { GenderColour, LanguageProfile } from './profile.js'

export * from './profile.js'

const PROFILES: Readonly<Record<Language, LanguageProfile>> = { de: GERMAN, it: ITALIAN, en: ENGLISH, nl: DUTCH }

export function profileOf(language: Language): LanguageProfile {
  return PROFILES[language]
}

/**
 * The colour of a gender, which follows the GENDER and never the article: masculine and common take
 * `categoryA`, feminine `categoryB`, neuter `categoryC`. A language with more than three classes shows the
 * label with no colour.
 */
export function genderColour(profile: LanguageProfile, gender: Gender): GenderColour | null {
  if (profile.genders.length > 3 || !profile.genders.some((entry) => entry.gender === gender)) return null
  switch (gender) {
    case 'masculine':
    case 'common':
      return 'categoryA'
    case 'feminine':
      return 'categoryB'
    case 'neuter':
      return 'categoryC'
  }
}

/** The outline a gender's box is drawn with, besides its colour: a colour alone is not a sign a colour-blind learner can read. */
export type GenderShape = 'square' | 'round' | 'tab'

/** The shape follows the same class as the colour: masculine and common are square, feminine round, neuter a tab (round on one side, square on the other). `null` where there is no colour either. */
export function genderShape(profile: LanguageProfile, gender: Gender): GenderShape | null {
  switch (genderColour(profile, gender)) {
    case 'categoryA':
      return 'square'
    case 'categoryB':
      return 'round'
    case 'categoryC':
      return 'tab'
    case null:
      return null
  }
}

export interface GenderBadge {
  readonly gender: Gender
  /** The article to write before the noun, or `null`: show the gender label instead. */
  readonly article: string | null
  readonly colour: GenderColour | null
  readonly shape: GenderShape | null
}

/** How a noun's gender is shown, or `null` when the language has no genders or does not list this one. */
export function genderBadge(profile: LanguageProfile, gender: Gender | undefined): GenderBadge | null {
  const entry = profile.genders.find((g) => g.gender === gender)
  if (gender === undefined || entry === undefined) return null
  return { gender, article: entry.article, colour: genderColour(profile, gender), shape: genderShape(profile, gender) }
}

/**
 * The article written before a noun: the noun's own `article` when it names one (the exception), the
 * plural article of a plural-only noun, else the profile's rule for its gender and spelling. `null` when the
 * language writes none.
 */
export function articleOf(profile: LanguageProfile, noun: Noun): string | null {
  if (noun.article !== undefined) return noun.article
  if (noun.pluralOnly === true) return profile.pluralArticle
  return noun.gender === undefined ? null : profile.articleFor(noun.term, noun.gender)
}

/** An article and its noun as written: `der Hund`, `l'acqua` (an apostrophe takes no space). */
export const withArticle = (article: string, term: string): string => (article.endsWith("'") ? `${article}${term}` : `${article} ${term}`)

/** A reflexive verb's lemma as the language writes it, or the term as it is. */
function withReflexive(profile: LanguageProfile, item: Item): string {
  const reflexive = item.kind === 'word' && item.pos === 'verb' && item.reflexive === true
  return reflexive && profile.reflexive !== null ? profile.reflexive.attach(item.term) : item.term
}

/** The word as it is written on a card and in a list: a noun with its article, a reflexive verb with its pronoun. */
export function shownTerm(profile: LanguageProfile, item: Item): string {
  if (item.kind !== 'word' || item.pos !== 'noun') return withReflexive(profile, item)
  const article = articleOf(profile, item)
  return article === null ? item.term : withArticle(article, item.term)
}

/**
 * The spellings accepted when a question asks for the word itself, the one shown first: a reflexive verb is
 * right with and without its pronoun. An exercise whose answers are written in the content does not use this.
 */
export function acceptedTerms(profile: LanguageProfile, item: Item): readonly string[] {
  const shown = withReflexive(profile, item)
  const bare = item.kind === 'word' && item.pos === 'verb' && item.reflexive === true && profile.reflexive !== null ? profile.reflexive.detach(item.term) : item.term
  return shown === bare ? [shown] : [shown, bare]
}

/** What the phone speaks for the word: its `speech` when the author wrote one, else the term with its reflexive pronoun. */
export function spokenTerm(profile: LanguageProfile, item: Item): string {
  return item.speech ?? withReflexive(profile, item)
}

/** The kinds of review card an item can have (a card is `<item>:<facet>`). */
export const FACETS = ['recognise', 'produce', 'gender', 'plural', 'idiom-meaning'] as const
export type Facet = (typeof FACETS)[number]

/**
 * The facets that apply to an item. A noun has a gender card when it has a gender, and a plural card when it
 * has a plural form: a plural-only noun (Eltern) has neither, a noun with no plural (`plural: null`) has no
 * plural card, a language without genders has no gender card.
 */
export function facetsOf(profile: LanguageProfile, item: Item): readonly Facet[] {
  if (item.kind === 'idiom') return ['idiom-meaning']
  const facets: Facet[] = ['recognise', 'produce']
  if (item.kind === 'word' && item.pos === 'noun' && item.pluralOnly !== true) {
    if (profile.genders.length > 0 && item.gender !== undefined) facets.push('gender')
    if (typeof item.plural === 'string') facets.push('plural')
  }
  return facets
}
