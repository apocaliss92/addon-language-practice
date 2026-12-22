import type { LanguageProfile } from './profile.js'
import { DEFAULT_MAX_WORDS, stripAccents } from './profile.js'

const NONE = new Set<string>()

/** German: ä ö ü ß are written ae oe ue ss, so both spellings meet; every other accent is dropped. */
function foldGerman(text: string): string {
  const spelled = text.normalize('NFC').toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
  return stripAccents(spelled)
}

export const GERMAN: LanguageProfile = {
  language: 'de',
  genders: [
    { gender: 'masculine', article: 'der' },
    { gender: 'feminine', article: 'die' },
    { gender: 'neuter', article: 'das' },
  ],
  nounsNeedPlural: true,
  verbRequiredFrom: { separable: 'A1', auxiliary: 'A2', participle: 'A2', preterite: 'A2' },
  fold: foldGerman,
  transliterates: true,
  capitalisedNouns: true,
  endingLetters: 2,
  caseWords: new Set([
    'der', 'die', 'das', 'den', 'dem', 'des', 'ein', 'eine', 'einen', 'einem', 'einer', 'eines',
    'kein', 'keine', 'keinen', 'keinem', 'keiner', 'mein', 'meine', 'meinen', 'meinem', 'meiner',
    'dein', 'deine', 'sein', 'seine', 'ihr', 'ihre',
  ]),
  maxWords: DEFAULT_MAX_WORDS,
}

export const ITALIAN: LanguageProfile = {
  language: 'it',
  genders: [
    { gender: 'masculine', article: 'il' },
    { gender: 'feminine', article: 'la' },
  ],
  nounsNeedPlural: true,
  verbRequiredFrom: { separable: null, auxiliary: 'A2', participle: 'A2', preterite: null },
  fold: stripAccents,
  transliterates: false,
  capitalisedNouns: false,
  endingLetters: 3,
  caseWords: NONE,
  maxWords: DEFAULT_MAX_WORDS,
}

export const ENGLISH: LanguageProfile = {
  language: 'en',
  genders: [],
  nounsNeedPlural: true,
  verbRequiredFrom: { separable: null, auxiliary: null, participle: null, preterite: null },
  fold: stripAccents,
  transliterates: false,
  capitalisedNouns: false,
  endingLetters: 1,
  caseWords: NONE,
  maxWords: DEFAULT_MAX_WORDS,
}

export const DUTCH: LanguageProfile = {
  language: 'nl',
  genders: [
    { gender: 'common', article: 'de' },
    { gender: 'neuter', article: 'het' },
  ],
  nounsNeedPlural: true,
  verbRequiredFrom: { separable: 'A1', auxiliary: 'A2', participle: 'A2', preterite: 'A2' },
  fold: stripAccents,
  transliterates: false,
  capitalisedNouns: false,
  endingLetters: 2,
  caseWords: new Set(['de', 'het', 'een']),
  maxWords: DEFAULT_MAX_WORDS,
}
