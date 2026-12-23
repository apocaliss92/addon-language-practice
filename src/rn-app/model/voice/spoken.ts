/** One word of the sentence, and whether the phone understood it. */
export interface SpokenWord {
  readonly word: string
  readonly understood: boolean
}

export interface Compared {
  readonly words: readonly SpokenWord[]
  readonly understood: number
  /** Every word was understood. */
  readonly complete: boolean
}

/** An apostrophe joins a word (we're, l'amico); the phone may write it with either mark or none, so it is not a break. */
const APOSTROPHES = /['\u2019`]/g

/** The words of a text as the learner reads them, each with its folded spelling; a token with no letter in it is not a word. */
function wordsOf(text: string, fold: (text: string) => string): readonly { readonly word: string; readonly key: string }[] {
  return text
    .split(/\s+/)
    .map((word) => ({ word, key: fold(word.replace(APOSTROPHES, '')) }))
    .filter((w) => w.key !== '')
}

/** Which of `expected` a heard sequence covers, in order, no word used twice (the longest common subsequence). */
function covered(expected: readonly string[], heard: readonly string[]): readonly boolean[] {
  const table = Array.from({ length: expected.length + 1 }, () => new Array<number>(heard.length + 1).fill(0))
  for (let i = expected.length - 1; i >= 0; i--) {
    for (let j = heard.length - 1; j >= 0; j--) {
      table[i]![j] = expected[i] === heard[j] ? (table[i + 1]![j + 1] ?? 0) + 1 : Math.max(table[i + 1]![j] ?? 0, table[i]![j + 1] ?? 0)
    }
  }
  const marks = expected.map(() => false)
  let i = 0
  let j = 0
  while (i < expected.length && j < heard.length) {
    if (expected[i] === heard[j]) {
      marks[i] = true
      i++
      j++
    } else if ((table[i + 1]![j] ?? 0) >= (table[i]![j + 1] ?? 0)) i++
    else j++
  }
  return marks
}

/**
 * The sentence against what the phone heard (the transcript and its alternatives). Words are compared the way the course's
 * language compares two spellings (`fold`: case, punctuation, ß/ss, spacing), so a recogniser's way of writing is never
 * the learner's mistake. The alternative that understood the most is the one shown.
 */
export function compareSpoken(expected: string, heard: readonly string[], fold: (text: string) => string): Compared {
  const words = wordsOf(expected, fold)
  const keys = words.map((w) => w.key)
  const best = heard
    .map((candidate) => covered(keys, wordsOf(candidate, fold).map((w) => w.key)))
    .reduce<readonly boolean[]>((top, marks) => (marks.filter(Boolean).length > top.filter(Boolean).length ? marks : top), keys.map(() => false))
  const understood = best.filter(Boolean).length
  return { words: words.map((w, i): SpokenWord => ({ word: w.word, understood: best[i] === true })), understood, complete: words.length > 0 && understood === words.length }
}
