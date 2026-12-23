import type { Gender } from '../content/item.js'
import type { LanguageProfile, ReflexiveRule } from './profile.js'
import { DEFAULT_MAX_WORDS, dropApostrophes, plainArticle, pronounBefore, stripAccents } from './profile.js'

const NONE = new Set<string>()
const NO_FORMS: ReadonlySet<string> = NONE

/** German: ä ö ü ß are written ae oe ue ss, so both spellings meet; every other accent is dropped. */
function foldGerman(text: string): string {
  const spelled = text.normalize('NFC').toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
  return stripAccents(dropApostrophes(spelled))
}

const GERMAN_GENDERS: LanguageProfile['genders'] = [
  { gender: 'masculine', article: 'der' },
  { gender: 'feminine', article: 'die' },
  { gender: 'neuter', article: 'das' },
]

export const GERMAN: LanguageProfile = {
  language: 'de',
  speechTag: 'de-DE',
  genders: GERMAN_GENDERS,
  pluralArticle: 'die',
  articleForms: new Set(['der', 'die', 'das']),
  articleFor: plainArticle(GERMAN_GENDERS),
  reflexive: pronounBefore('sich'),
  cases: ['accusative', 'dative', 'genitive'],
  persons: ['ich', 'du', 'er', 'wir', 'ihr', 'sie'],
  nounsNeedPlural: true,
  verbRequiredFrom: { separable: 'A1', auxiliary: 'A2', participle: 'A2', preterite: 'A2' },
  fold: foldGerman,
  joinsApostrophe: true,
  transliterates: true,
  capitalisedNouns: true,
  endingLetters: 2,
  caseWords: new Set([
    'der', 'die', 'das', 'den', 'dem', 'des', 'ein', 'eine', 'einen', 'einem', 'einer', 'eines',
    'kein', 'keine', 'keinen', 'keinem', 'keiner', 'mein', 'meine', 'meinen', 'meinem', 'meiner',
    'dein', 'deine', 'sein', 'seine', 'ihr', 'ihre',
  ]),
  negations: ['nicht', 'kein*', 'nie', 'niemals', 'nichts'],
  maxWords: DEFAULT_MAX_WORDS,
}

/** A masculine noun takes `lo` before s+consonant, z, gn, ps, pn, x and y; every noun takes `l'` before a vowel. */
const LO_START = /^(s[^aeiouàèéìòù\s]|z|gn|ps|pn|x|y)/i
const VOWEL_START = /^[aeiouàèéìòùh]/i

/** The Italian article of a noun, from its first letters. `h` is silent (l'hotel); override the exceptions on the noun. */
function italianArticle(term: string, gender: Gender): string | null {
  const word = term.normalize('NFC').trim()
  if (VOWEL_START.test(word)) return "l'"
  if (gender === 'feminine') return 'la'
  return LO_START.test(word) ? 'lo' : 'il'
}

/** Italian attaches `si` to the infinitive: lavare > lavarsi, porre > porsi. */
const ITALIAN_REFLEXIVE: ReflexiveRule = (lemma) => (lemma.endsWith('si') ? lemma : lemma.endsWith('rre') ? `${lemma.slice(0, -3)}rsi` : lemma.endsWith('e') ? `${lemma.slice(0, -1)}si` : `${lemma}si`)

const ITALIAN_GENDERS: LanguageProfile['genders'] = [
  { gender: 'masculine', article: 'il' },
  { gender: 'feminine', article: 'la' },
]

export const ITALIAN: LanguageProfile = {
  language: 'it',
  speechTag: 'it-IT',
  genders: ITALIAN_GENDERS,
  pluralArticle: null,
  articleForms: new Set(['il', 'lo', "l'", 'la', 'i', 'gli', 'le']),
  articleFor: italianArticle,
  reflexive: ITALIAN_REFLEXIVE,
  cases: [],
  persons: ['io', 'tu', 'lui', 'noi', 'voi', 'loro'],
  nounsNeedPlural: true,
  verbRequiredFrom: { separable: null, auxiliary: 'A2', participle: 'A2', preterite: null },
  fold: stripAccents,
  joinsApostrophe: false,
  transliterates: false,
  capitalisedNouns: false,
  endingLetters: 3,
  caseWords: NONE,
  negations: ['non', 'mai', 'niente', 'nulla', 'nessun*'],
  maxWords: DEFAULT_MAX_WORDS,
}

export const ENGLISH: LanguageProfile = {
  language: 'en',
  speechTag: 'en-US',
  genders: [],
  pluralArticle: null,
  articleForms: NO_FORMS,
  articleFor: () => null,
  reflexive: null,
  cases: [],
  persons: ['I', 'you', 'he', 'we', 'they'],
  nounsNeedPlural: true,
  verbRequiredFrom: { separable: null, auxiliary: null, participle: null, preterite: null },
  fold: stripAccents,
  joinsApostrophe: false,
  transliterates: false,
  capitalisedNouns: false,
  endingLetters: 1,
  caseWords: NONE,
  negations: ['not', 'no', 'never', 'nothing', 'nobody'],
  maxWords: DEFAULT_MAX_WORDS,
}

const DUTCH_GENDERS: LanguageProfile['genders'] = [
  { gender: 'common', article: 'de' },
  { gender: 'neuter', article: 'het' },
]

export const DUTCH: LanguageProfile = {
  language: 'nl',
  speechTag: 'nl-NL',
  genders: DUTCH_GENDERS,
  pluralArticle: 'de',
  articleForms: new Set(['de', 'het']),
  articleFor: plainArticle(DUTCH_GENDERS),
  reflexive: pronounBefore('zich'),
  cases: [],
  persons: ['ik', 'jij', 'hij', 'wij', 'jullie', 'zij'],
  nounsNeedPlural: true,
  verbRequiredFrom: { separable: 'A1', auxiliary: 'A2', participle: 'A2', preterite: 'A2' },
  fold: stripAccents,
  joinsApostrophe: false,
  transliterates: false,
  capitalisedNouns: false,
  endingLetters: 2,
  caseWords: new Set(['de', 'het', 'een']),
  negations: ['niet', 'geen', 'nooit', 'niets'],
  maxWords: DEFAULT_MAX_WORDS,
}
