/** Character-trigram overlap between texts, for the near-duplicate warning. */
import { normalizeAnswer } from '../../shared/answer-check.js'

/** Texts at or above this trigram overlap are reported as near-duplicates. */
export const NEAR_DUPLICATE = 0.8

export interface TextEntry {
  readonly id: string
  readonly text: string
}

export function trigrams(text: string): ReadonlySet<string> {
  const padded = `  ${normalizeAnswer(text)} `
  const out = new Set<string>()
  for (let i = 0; i + 3 <= padded.length; i += 1) out.add(padded.slice(i, i + 3))
  return out
}

export function overlap(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  let shared = 0
  for (const g of a) if (b.has(g)) shared += 1
  const union = a.size + b.size - shared
  return union === 0 ? 0 : shared / union
}

export interface SimilarPair {
  readonly a: TextEntry
  readonly b: TextEntry
  readonly score: number
}

/** Pairs of different texts above `threshold`. An inverted index keeps a whole course affordable. */
export function similarPairs(entries: readonly TextEntry[], threshold: number): readonly SimilarPair[] {
  const grams = entries.map((e) => trigrams(e.text))
  const postings = new Map<string, number[]>()
  grams.forEach((set, i) => {
    for (const g of set) {
      const list = postings.get(g)
      if (list === undefined) postings.set(g, [i])
      else list.push(i)
    }
  })
  const out: SimilarPair[] = []
  entries.forEach((a, i) => {
    const counts = new Map<number, number>()
    for (const g of grams[i] ?? []) {
      const list = postings.get(g) ?? []
      if (list.length > 300) continue
      for (const j of list) if (j > i) counts.set(j, (counts.get(j) ?? 0) + 1)
    }
    for (const j of counts.keys()) {
      const b = entries[j]
      if (b === undefined || normalizeAnswer(a.text) === normalizeAnswer(b.text)) continue
      const score = overlap(grams[i] ?? new Set(), grams[j] ?? new Set())
      if (score >= threshold) out.push({ a, b, score })
    }
  })
  return out
}
