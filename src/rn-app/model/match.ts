/** The match exercise while the learner is pairing: `pairs[left]` is the right word paired to that left word. */
export interface MatchState {
  readonly pairs: readonly (number | null)[]
  /** The left word tapped and waiting for its right word. */
  readonly pending: number | null
  /** Left words in the order their pairs were made: the number drawn on both sides of a pair. */
  readonly formed: readonly number[]
}

export const emptyMatch = (count: number): MatchState => ({ pairs: Array.from({ length: count }, () => null), pending: null, formed: [] })

const without = (formed: readonly number[], left: number): readonly number[] => formed.filter((l) => l !== left)

/** A left word: tapping the waiting one lets it go; tapping a paired one breaks its pair and waits for a new right word. */
export function tapLeft(state: MatchState, left: number): MatchState {
  if (state.pending === left) return { ...state, pending: null }
  if (state.pairs[left] === null) return { ...state, pending: left }
  return { pairs: state.pairs.map((p, i) => (i === left ? null : p)), pending: left, formed: without(state.formed, left) }
}

/** A right word: pairs it with the waiting left word (taking it from another left word); with none waiting it only breaks its own pair. */
export function tapRight(state: MatchState, right: number): MatchState {
  const owner = state.pairs.indexOf(right)
  if (state.pending === null) {
    if (owner < 0) return state
    return { ...state, pairs: state.pairs.map((p, i) => (i === owner ? null : p)), formed: without(state.formed, owner) }
  }
  const left = state.pending
  const pairs = state.pairs.map((p, i) => (i === left ? right : i === owner ? null : p))
  return { pairs, pending: null, formed: [...without(without(state.formed, left), owner), left] }
}

export const isComplete = (state: MatchState): boolean => state.pairs.length > 0 && state.pairs.every((p) => p !== null)

/** The 1-based number of the pair this left word is in, or null when it has none. */
export function pairNumber(state: MatchState, left: number): number | null {
  const at = state.formed.indexOf(left)
  return at < 0 ? null : at + 1
}

/** The number of the pair this right word is in. */
export function rightPairNumber(state: MatchState, right: number): number | null {
  const left = state.pairs.indexOf(right)
  return left < 0 ? null : pairNumber(state, left)
}

/** A word longer than this does not fit a half-width column at the phone's width, at the normal text size. */
const MAX_COLUMN_WORD = 12

/** The longest unbroken run of letters in a label: a German compound is one run, a phrase is many short ones. */
const longestWord = (label: string): number => Math.max(0, ...label.split(/\s+/).map((word) => word.length))

/**
 * Whether the two columns are laid one above the other: some word is too long for a half-width column. Judged from the
 * text alone, so no language needs a list. At a larger text size fewer letters fit a column, in proportion: `textScale` is
 * the device's text scale (1 = normal; a smaller one is not trusted, the column never gets wider than the normal one).
 */
export function isStacked(pairs: readonly { readonly left: string; readonly right: string }[], textScale: number = 1): boolean {
  const fits = Math.floor(MAX_COLUMN_WORD / Math.max(1, Number.isFinite(textScale) ? textScale : 1))
  return pairs.some((pair) => longestWord(pair.left) > fits || longestWord(pair.right) > fits)
}
