/**
 * Answer checking, pure. A typed answer is compared leniently: case, accents, punctuation and
 * repeated spaces are never graded (a learner who has no accented keyboard is not wrong), word
 * order and the words themselves are.
 */

import type { Language } from './content-schema.js'

/** Lower-case, accents removed, every non-letter/digit run turned into one space. */
export function normalizeAnswer(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

export type TextVerdict = 'right' | 'right-note' | 'almost' | 'wrong'
/** What the learner wrote differently from the listed answer, when it was still accepted. */
export type TextNote = 'accent' | 'umlaut' | 'capital'

export interface TextJudgement {
  readonly verdict: TextVerdict
  readonly note: TextNote | null
}

export interface TextRules {
  /** The language the learner writes in. */
  readonly language: Language
  /** An exercise whose point is an accent (e / è): a missing or wrong accent is wrong. */
  readonly strictAccents?: boolean
  /** Spellings that fold to an accepted answer but are another word (Masse for Maße): wrong. */
  readonly distinct?: readonly string[]
  /** Other valid forms the exercise can show; a typo that lands on one is wrong, never "almost". */
  readonly others?: readonly string[]
}

/** German forms that carry the case: an edit to one of them is a different form, not a typo. */
const GERMAN_ARTICLES: ReadonlySet<string> = new Set([
  'der', 'die', 'das', 'den', 'dem', 'des', 'ein', 'eine', 'einen', 'einem', 'einer', 'eines',
  'kein', 'keine', 'keinen', 'keinem', 'keiner', 'mein', 'meine', 'meinen', 'meinem', 'meiner',
  'dein', 'deine', 'sein', 'seine', 'ihr', 'ihre',
])
/** Fewest letters an answer needs before one wrong letter can be a typo rather than another word. */
export const ALMOST_MIN_LETTERS = 5

/** How many closing letters of a word are its ending (a different ending is another form, not a typo). */
const ENDING_LETTERS: Readonly<Record<Language, number>> = { en: 1, de: 2, it: 3 }

/** The letter-and-digit words of a text, as written. */
function wordsOf(text: string): readonly string[] {
  return text.match(/[\p{L}\p{N}]+/gu) ?? []
}

const isUpper = (word: string): boolean => word !== '' && word === word.charAt(0).toUpperCase() + word.slice(1) && word.charAt(0) !== word.charAt(0).toLowerCase()
const isLower = (word: string): boolean => word.charAt(0) !== word.charAt(0).toUpperCase()

/**
 * A German noun is capitalised; the first word of a longer answer is capitalised for another reason, so
 * only the later words (or the single word) count.
 */
function missingGermanCapital(listed: string, typed: string): boolean {
  const want = wordsOf(listed)
  const given = wordsOf(typed)
  return want.some((word, i) => (want.length === 1 || i > 0) && isUpper(word) && isLower(given[i] ?? ''))
}

/** Case and punctuation ignored, accents KEPT. */
function plain(text: string): string {
  return text.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

function stripMarks(text: string): string {
  return text.normalize('NFD').replace(/\p{M}+/gu, '')
}

/** German: ä ö ü ß are written ae oe ue ss, so both spellings meet; every other accent is dropped. */
function foldGerman(text: string): string {
  const spelled = text.normalize('NFC').toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
  return normalizeAnswer(spelled)
}

function fold(language: Language, text: string): string {
  return language === 'de' ? foldGerman(text) : normalizeAnswer(text)
}

function editDistanceIsOne(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false
  let i = 0
  while (i < a.length && i < b.length && a[i] === b[i]) i += 1
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1) && i < a.length
  const [short, long] = a.length < b.length ? [a, b] : [b, a]
  return short.slice(i) === long.slice(i + 1)
}

function commonPrefix(a: string, b: string): number {
  let i = 0
  while (i < a.length && i < b.length && a[i] === b[i]) i += 1
  return i
}

/**
 * One word differs by one edit, and the edit is a typo in the stem: not a German article, and not at the
 * end of the word (a changed ending is another valid form: gatto/gatti, dem Freund/dem Freunde).
 */
function isTypo(language: Language, given: string, target: string): boolean {
  const a = given.split(' ')
  const b = target.split(' ')
  if (a.length !== b.length) return false
  const at = a.findIndex((word, i) => word !== b[i])
  if (at === -1) return false
  if (a.some((word, i) => i !== at && word !== b[i])) return false
  const word = a[at] ?? ''
  const want = b[at] ?? ''
  if (!editDistanceIsOne(word, want)) return false
  if (language === 'de' && (GERMAN_ARTICLES.has(word) || GERMAN_ARTICLES.has(want))) return false
  const endLength = ENDING_LETTERS[language]
  return commonPrefix(word, want) < want.length - endLength
}

/**
 * A typed answer judged per language. `right` is the listed answer up to case, punctuation and spacing.
 * `right-note` is accepted with a remark: an Italian accent left out, or German ae/oe/ue/ss for ä/ö/ü/ß
 * (never a missing umlaut: schon is not schön). `almost` is a single typo, five letters or more, that
 * does not touch an ending or an article. Everything else is `wrong`.
 */
export function judgeText(input: string, accepted: readonly string[], rules: TextRules): TextJudgement {
  const { language } = rules
  const given = fold(language, input)
  if (given === '') return { verdict: 'wrong', note: null }
  const typed = plain(input)
  const exact = accepted.find((answer) => plain(answer) === typed)
  if (exact !== undefined) {
    return language === 'de' && missingGermanCapital(exact, input) ? { verdict: 'right-note', note: 'capital' } : { verdict: 'right', note: null }
  }
  if (rules.distinct?.some((form) => plain(form) === typed)) return { verdict: 'wrong', note: null }

  const folded = accepted.find((answer) => fold(language, answer) === given)
  if (folded !== undefined) {
    const accentOnly = stripMarks(plain(folded)) === stripMarks(typed)
    if (accentOnly && rules.strictAccents === true && language !== 'de') return { verdict: 'wrong', note: null }
    return { verdict: 'right-note', note: accentOnly ? 'accent' : 'umlaut' }
  }

  if (rules.others?.some((form) => fold(language, form) === given)) return { verdict: 'wrong', note: null }
  const near = accepted.some((answer) => {
    const target = fold(language, answer)
    if (target.replace(/ /g, '').length < ALMOST_MIN_LETTERS) return false
    if (stripMarks(plain(answer)) === stripMarks(typed)) return false
    return isTypo(language, given, target)
  })
  return { verdict: near ? 'almost' : 'wrong', note: null }
}

/** A multiple-choice pick against the index of the right option; no pick is wrong. */
export function checkChoice(picked: number | null, answer: number): boolean {
  return picked !== null && picked === answer
}

/** The built word order against the target order (every word must be placed). */
export function checkReorder(built: readonly string[], target: readonly string[]): boolean {
  if (built.length === 0 || built.length !== target.length) return false
  return built.every((word, i) => normalizeAnswer(word) === normalizeAnswer(target[i] ?? ''))
}
