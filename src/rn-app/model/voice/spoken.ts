/** One word of the sentence, and whether the phone understood it. */
export interface SpokenWord {
  readonly word: string
  readonly understood: boolean
}

export interface Compared {
  readonly words: readonly SpokenWord[]
  readonly understood: number
  /** Every word was understood and nothing was added to it: no negation the sentence lacks, no run of extra words. */
  readonly complete: boolean
  /** What was heard added to the sentence (a negation it lacks, or clearly more words): never complete, never wrong. */
  readonly surplus: boolean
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

/** What the course's language says about how its words are spelled and which of them turn a sentence around. */
export interface Spelling {
  readonly fold: (text: string) => string
  readonly negations: readonly string[]
}

const isNegation = (key: string, negations: readonly string[]): boolean => negations.some((n) => (n.endsWith('*') ? key.startsWith(n.slice(0, -1)) : key === n))

/** Extra words that are not a negation are tolerated up to this many (a hesitation, a repeated word, a greeting). */
const TOLERATED_EXTRA_WORDS = 2

/** The heard words added a negation the target does not have, or clearly more words than it. */
function addsToTarget(expected: readonly string[], heard: readonly string[], negations: readonly string[]): boolean {
  const count = (keys: readonly string[]): number => keys.filter((k) => isNegation(k, negations)).length
  if (count(heard) > count(expected)) return true
  return heard.length > expected.length + Math.max(TOLERATED_EXTRA_WORDS, Math.floor(expected.length / 2))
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
 * the learner's mistake. The alternative that understood the most is the one shown, one without a surplus first.
 * A heard sentence with a negation the target lacks, or clearly more words, is not complete: it is offered again
 * or accepted, never judged wrong.
 */
export function compareSpoken(expected: string, heard: readonly string[], spelling: Spelling): Compared {
  const words = wordsOf(expected, spelling.fold)
  const keys = words.map((w) => w.key)
  interface Candidate {
    readonly marks: readonly boolean[]
    readonly surplus: boolean
  }
  const candidates = heard.map((text): Candidate => {
    const heardKeys = wordsOf(text, spelling.fold).map((w) => w.key)
    return { marks: covered(keys, heardKeys), surplus: addsToTarget(keys, heardKeys, spelling.negations) }
  })
  const none: Candidate = { marks: keys.map(() => false), surplus: false }
  const score = (c: Candidate): number => c.marks.filter(Boolean).length * 2 + (c.surplus ? 0 : 1)
  const best = candidates.reduce<Candidate>((top, c) => (score(c) > score(top) ? c : top), none)
  const understood = best.marks.filter(Boolean).length
  return {
    words: words.map((w, i): SpokenWord => ({ word: w.word, understood: best.marks[i] === true })),
    understood,
    surplus: best.surplus,
    complete: words.length > 0 && understood === words.length && !best.surplus,
  }
}
