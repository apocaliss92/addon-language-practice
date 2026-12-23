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

/**
 * The folds a typed query is looked up under, in order: the query itself, then (when it spells an umlaut
 * out, `schoen`, `Maedchen`) the same with the vowel alone, which is how `schön` and `Mädchen` are folded.
 */
export function queryFolds(query: string): readonly string[] {
  const fold = foldWord(query)
  const collapsed = fold.replace(/([aou])e/g, '$1')
  return collapsed === fold ? [fold] : [fold, collapsed]
}
