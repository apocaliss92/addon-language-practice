import type { Language } from '../content/common.js'
import type { Gender } from '../content/item.js'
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

export interface GenderBadge {
  readonly gender: Gender
  /** The article to write before the noun, or `null`: show the gender label instead. */
  readonly article: string | null
  readonly colour: GenderColour | null
}

/** How a noun's gender is shown, or `null` when the language has no genders or does not list this one. */
export function genderBadge(profile: LanguageProfile, gender: Gender | undefined): GenderBadge | null {
  const entry = profile.genders.find((g) => g.gender === gender)
  if (gender === undefined || entry === undefined) return null
  return { gender, article: entry.article, colour: genderColour(profile, gender) }
}
