import { typedAnswers, type Exercise, type Language } from '../../shared/content-schema.js'
import { shuffledOrder } from '../../shared/shuffle.js'

/** The tile that writes a space, in an answer of two words. */
export const SPACE_TILE = ' '

/** Most words an answer has while its tiles are still its exact letters; a longer one is a sentence. */
export const EXACT_MAX_WORDS = 2

/**
 * `exact`: the letters of the answer, each tile used once. `special`: the letters a phone keyboard hides
 * behind a long press, each usable any number of times.
 */
export type LetterKind = 'exact' | 'special'

export interface LetterTiles {
  readonly kind: LetterKind
  /** One letter each, composed (NFC); `SPACE_TILE` is the space. */
  readonly tiles: readonly string[]
}

/** A cursor or a selection in the field, in the units the field reports. */
export interface Caret {
  readonly start: number
  readonly end: number
}

export interface Inserted {
  readonly text: string
  /** Where the cursor belongs after the letter. */
  readonly caret: number
}

/** The letters offered under a sentence, per language the learner writes. */
const SPECIAL: Readonly<Record<Language, readonly string[]>> = {
  de: ['ä', 'ö', 'ü', 'ß'],
  it: ['à', 'è', 'é', 'ì', 'ò', 'ù'],
  en: [],
  nl: ['é', 'ë', 'ï'],
}

/** What the answer check accepts in place of a letter (`languages/profiles`): the pair dims the letter's tile. */
const WRITTEN_AS: Readonly<Record<string, string>> = { ae: 'ä', oe: 'ö', ue: 'ü', ss: 'ß' }

/**
 * The tiles of one word: its letters, and any mark INSIDE it (the apostrophe of «Dov'è», a hyphen). The answer
 * check reads such a mark as a word break, so the word spelled without it is another answer. The marks around
 * a word (a comma, a full stop, quotes) are never graded and get no tile.
 */
const lettersOf = (word: string): readonly string[] => Array.from(word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))

/** The apostrophes and hyphens a phone keyboard writes, as the plain ones: either dims the tile of the other. */
const plainMarks = (text: string): string => text.replace(/[\u2018\u2019\u02bc]/gu, "'").replace(/[\u2010\u2011]/gu, '-')

/** A mix of the letters that is not the word itself, unless every order is the word. */
function mixed(letters: readonly string[], seed: string): readonly string[] {
  const word = letters.join('')
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const order = shuffledOrder(letters.length, `${seed}:${attempt}`)
    const tiles = order.map((i) => letters[i] ?? '')
    if (tiles.join('') !== word) return tiles
  }
  // Moving the first letter to the end changes the word whenever its letters are not all the same.
  return [...letters.slice(1), ...letters.slice(0, 1)]
}

/**
 * The tiles shown under a typed answer, or null when there are none to show (not a typed exercise, or a
 * sentence in a language with no hidden letters). They follow the FIRST accepted answer; the order is fixed
 * by the exercise and the seed, so it holds for one showing and changes when the caller's seed does (the lesson
 * player and the review both put the re-ask in it).
 */
export function letterTilesOf(exercise: Exercise, language: Language, seed: string): LetterTiles | null {
  const primary = typedAnswers(exercise)?.[0]
  if (primary === undefined) return null
  const words = primary.normalize('NFC').split(/\s+/u).map(lettersOf).filter((letters) => letters.length > 0)
  if (words.length === 0) return null
  if (words.length > EXACT_MAX_WORDS) {
    const tiles = SPECIAL[language]
    return tiles.length === 0 ? null : { kind: 'special', tiles }
  }
  const tiles = mixed(words.flat(), `${exercise.id}:${seed}:letters`)
  return { kind: 'exact', tiles: words.length > 1 ? [...tiles, ...words.slice(1).map(() => SPACE_TILE)] : tiles }
}

const sameLetter = (tile: string, letter: string): boolean => tile.toLowerCase() === letter.toLowerCase()

/**
 * Which tiles the text has used, derived from the text alone: the same text always dims the same tiles, so
 * typing on the keyboard, deleting from the middle or a text replaced as a whole need no bookkeeping. A letter
 * takes the first free tile written exactly like it, else one in the other case; ae/oe/ue/ss take the tile of
 * ä/ö/ü/ß when the two letters have no tiles of their own. Letters the word does not have use nothing.
 */
export function usedTiles(text: string, shown: readonly string[]): readonly boolean[] {
  const letters = Array.from(plainMarks(text.normalize('NFC')))
  const tiles = shown.map(plainMarks)
  const owner: (number | null)[] = tiles.map(() => null)
  const tileOf: (number | null)[] = letters.map(() => null)
  const paired = new Set<number>()
  const take = (at: number, same: (tile: string, letter: string) => boolean): void => {
    const letter = letters[at] ?? ''
    const free = tiles.findIndex((tile, i) => owner[i] === null && (tile === SPACE_TILE ? /^\s$/u.test(letter) : same(tile, letter)))
    if (free === -1) return
    owner[free] = at
    tileOf[at] = free
  }
  const sweep = (): void => {
    for (const same of [(tile: string, letter: string): boolean => tile === letter, sameLetter]) {
      letters.forEach((_, at) => {
        if (tileOf[at] === null && !paired.has(at)) take(at, same)
      })
    }
  }
  sweep()
  // A pair written for one letter: at least one of the two found no tile, and the letter's tile is free.
  letters.forEach((_, at) => {
    if (tileOf[at] !== null || paired.has(at)) return
    for (const first of [at, at - 1]) {
      const second = first + 1
      if (first < 0 || second >= letters.length || paired.has(first) || paired.has(second)) continue
      const letter = WRITTEN_AS[`${letters[first] ?? ''}${letters[second] ?? ''}`.toLowerCase()]
      const free = letter === undefined ? -1 : tiles.findIndex((tile, i) => owner[i] === null && sameLetter(tile, letter))
      if (free === -1) continue
      for (const part of [first, second]) {
        const held = tileOf[part] ?? null
        if (held !== null) owner[held] = null
        tileOf[part] = null
        paired.add(part)
      }
      owner[free] = first
      return
    }
  })
  // A pair may have given a tile back (the e of ae): a letter still waiting takes it.
  sweep()
  return owner.map((at) => at !== null)
}

/** The text with a letter written at the cursor, over a selection; a cursor past the end is the end. */
export function insertLetter(text: string, letter: string, caret: Caret): Inserted {
  const start = Math.min(Math.max(caret.start, 0), text.length)
  const end = Math.min(Math.max(caret.end, start), text.length)
  return { text: `${text.slice(0, start)}${letter}${text.slice(end)}`, caret: start + letter.length }
}

/** The text without its last letter, the accent written after it included. */
export function dropLastLetter(text: string): string {
  return text.replace(/\P{M}\p{M}*$/u, '')
}
