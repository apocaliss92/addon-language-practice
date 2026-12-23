/**
 * Where a word stands in the answer to a search: one rule for our own words and for the pack's, so the
 * order is the same with a pack ready, absent or damaged. The best first:
 *
 * 1. `head-typed`    the headword exactly as typed (`Fahrt`);
 * 2. `head-near`     the headword but for capitals, or for `ß` typed `ss` (`haus`, `strasse`);
 * 3. `form-typed`    a form exactly as typed (`fährt`, `Äpfel`);
 * 4. `form-near`     a form but for capitals or `ß` (`hunde`);
 * 5. `head-accent`   the headword but for accents, or with an umlaut typed as two letters (`schon`, `schoen`);
 * 6. `form-accent`   a form but for accents (`fuhre` for `führe`);
 * 7. `prefix`        a headword that starts with what was typed;
 * 8. `prefix-guess`  a headword that starts with it once its umlauts are spelled out (`maedch`).
 */
import { foldWord, nearWord, queryFolds, spelledOut, spellsUmlauts } from '../../shared/dictionary/fold.js'
import type { Match } from '../../shared/dictionary/schema.js'

export const PLACE = { 'head-typed': 0, 'head-near': 1, 'form-typed': 2, 'form-near': 3, 'head-accent': 4, 'form-accent': 5, prefix: 6, 'prefix-guess': 7 } as const
export type Place = keyof typeof PLACE
export const MATCH_OF: Readonly<Record<Place, Match>> = {
  'head-typed': 'exact',
  'head-near': 'exact',
  'form-typed': 'form',
  'form-near': 'form',
  'head-accent': 'accent',
  'form-accent': 'form-accent',
  prefix: 'prefix',
  'prefix-guess': 'prefix',
}

/** What was typed, read once. */
export interface Asked {
  readonly typed: string
  readonly near: string
  /** The fold of the query, then, when an umlaut may have been typed as two letters, the fold with the vowel alone. */
  readonly folds: readonly string[]
  readonly first: string
  /** Whether the language spells its umlauts out: only then is a word looked for by its spelled-out start. */
  readonly spells: boolean
}

export function askedOf(query: string, language: string): Asked {
  const folds = queryFolds(query, language)
  return { typed: query.normalize('NFC').replace(/\s+/g, ' ').trim(), near: nearWord(query), folds, first: folds[0] ?? '', spells: spellsUmlauts(language) }
}

/** A word as the rule reads it; our own words are read once, at load. */
export interface WordKey {
  readonly written: string
  readonly near: string
  readonly fold: string
  readonly spelled: string
}

export function keyOf(written: string): WordKey {
  const word = written.normalize('NFC').replace(/\s+/g, ' ').trim()
  return { written: word, near: nearWord(word), fold: foldWord(word), spelled: spelledOut(word) }
}

type Closeness = 'typed' | 'near' | 'accent'

function closeness(asked: Asked, key: WordKey): Closeness | null {
  if (key.written === asked.typed) return 'typed'
  if (key.near === asked.near) return 'near'
  // Under the second fold a word counts only when it is the query spelled out: `Poet` is not `Pot`.
  if (key.fold === asked.first || (asked.folds.includes(key.fold) && key.spelled === asked.first)) return 'accent'
  return null
}

const best = (asked: Asked, keys: readonly WordKey[]): Closeness | null => {
  let found: Closeness | null = null
  for (const key of keys) {
    const close = closeness(asked, key)
    if (close === 'typed') return close
    if (close !== null && (found === null || close === 'near')) found = close
  }
  return found
}

/**
 * The place of a word with these headwords (one, or the parts of a meaning) and these forms; null when it
 * is not an answer.
 */
export function placeOf(asked: Asked, heads: readonly WordKey[], forms: readonly WordKey[]): Place | null {
  if (asked.first === '') return null
  const head = best(asked, heads)
  if (head === 'typed') return 'head-typed'
  if (head === 'near') return 'head-near'
  const form = best(asked, forms)
  if (form === 'typed') return 'form-typed'
  if (form === 'near') return 'form-near'
  if (head === 'accent') return 'head-accent'
  if (form === 'accent') return 'form-accent'
  if (heads.some((key) => key.fold.startsWith(asked.first))) return 'prefix'
  if (asked.spells && heads.some((key) => key.spelled.startsWith(asked.first))) return 'prefix-guess'
  return null
}
