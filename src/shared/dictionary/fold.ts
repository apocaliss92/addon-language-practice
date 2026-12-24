/**
 * How a word is folded for lookup, the same function when a pack is built and when it is searched: lower
 * case, accents and umlauts dropped (`schön` and `schon` meet), `ß` as `ss`, spaces collapsed. The fold is
 * only a search key: what the learner reads is always the word as written.
 */
const SPELLED: Readonly<Record<string, string>> = { ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o', đ: 'd', ł: 'l' }

export function foldWord(word: string): string {
  return word
    .normalize('NFC')
    .toLowerCase()
    .replace(/[ßæœøđł]/g, (c) => SPELLED[c] ?? c)
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** The languages whose umlauts are spelled out with an `e` when a keyboard lacks them (`schoen`, `Maedchen`). */
const SPELLS_UMLAUTS: ReadonlySet<string> = new Set(['de'])
const UMLAUTS: Readonly<Record<string, string>> = { ä: 'ae', ö: 'oe', ü: 'ue' }

export const spellsUmlauts = (language: string): boolean => SPELLS_UMLAUTS.has(language)

/**
 * A word but for its capitals and for `ß` written `ss`: what a person types on a keyboard without a shift
 * key or without the letter (`haus` for `Haus`, `strasse` for `Straße`). Accents and umlauts stay.
 */
export function nearWord(word: string): string {
  return word.normalize('NFC').toLowerCase().replace(/ß/g, 'ss').replace(/\s+/g, ' ').trim()
}

/** A word the way it is typed without umlauts, folded: `schön` as `schoen`, `Mädchen` as `maedchen`. */
export function spelledOut(word: string): string {
  return foldWord(word.normalize('NFC').toLowerCase().replace(/[äöü]/g, (c) => UMLAUTS[c] ?? c))
}

/**
 * The folds a typed query is looked up under, in order: the query itself, then, in a language that spells
 * umlauts out and when the query has such a spelling (`schoen`, `Maedchen`), the same with the vowel alone,
 * which is how `schön` and `Mädchen` are folded. The second fold is a guess: a word found under it counts
 * only when `spelledOut` of the word is the first fold (`Poet` is not `Pot`). The words that merely start
 * with the query are found the same way: by what they start with once spelled out (`place.ts`).
 */
export function queryFolds(query: string, language: string): readonly string[] {
  const fold = foldWord(query)
  if (!SPELLS_UMLAUTS.has(language)) return [fold]
  const collapsed = fold.replace(/([aou])e/g, '$1')
  return collapsed === fold ? [fold] : [fold, collapsed]
}
