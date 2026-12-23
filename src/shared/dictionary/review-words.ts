/**
 * The dictionary words a learner put in review. A word of ours is in the lessons, so its card needs only
 * the item id; a dictionary word is in no module the phone holds, so what its card shows (the word, its
 * meaning, part of speech and gender) is kept with the progress, under the word's stable dictionary id.
 * The card itself is an ordinary card, `<id>:recognise`, in the card shards like any other.
 *
 * The list is a stored value of its own (like the mistakes list): it changes rarely, and the head is
 * written on every answer. Two copies merge per word by the later `at`, as a whole; a list past the bound
 * is cut the same way everywhere, the oldest first. A card whose word was cut has nothing to show and is
 * skipped by the app. Nothing here removes a word: removal needs a marker that outlives a merge, and is
 * not built yet.
 */
import { z } from 'zod'
import { GenderSchema } from '../content/item.js'
import { DICT_POS, isDictionaryId } from './ids.js'

/** Words kept at most. With the longest id and texts one entry is about 570 bytes: the value stays under the 256 KB one stored value may have. */
export const MAX_REVIEW_WORDS = 400
export const MAX_REVIEW_TERM = 80
export const MAX_REVIEW_MEANING = 120

/** What a review card of a dictionary word is made from: the hub's word page gives it (`reviewWord`). */
export const ReviewWordSchema = z.object({
  term: z.string().min(1).max(MAX_REVIEW_TERM),
  meaning: z.string().min(1).max(MAX_REVIEW_MEANING),
  pos: z.enum(DICT_POS).optional(),
  gender: GenderSchema.optional(),
})
export type ReviewWord = z.infer<typeof ReviewWordSchema>

export const StoredWordSchema = ReviewWordSchema.extend({
  /** When the learner added it; the later one wins a merge. */
  at: z.string().min(1).max(40),
})
export type StoredWord = z.infer<typeof StoredWordSchema>
export type ReviewWords = Readonly<Record<string, StoredWord>>

const WordIdSchema = z.string().min(1).max(100).refine(isDictionaryId, 'a dictionary word id')

export const ReviewWordsSchema = z.record(WordIdSchema, StoredWordSchema).refine((words) => Object.keys(words).length <= MAX_REVIEW_WORDS, 'too many words')

/** The later addition wins as a whole; two of the same instant keep the one whose text sorts first, so every copy picks the same. */
export function mergeWord(a: StoredWord, b: StoredWord): StoredWord {
  if (a.at !== b.at) return a.at > b.at ? a : b
  return JSON.stringify(a) <= JSON.stringify(b) ? a : b
}

/** At most `MAX_REVIEW_WORDS`: the oldest additions go first, then by id, a total order every copy cuts the same way. The result lists its ids in order. */
export function capWords(words: ReviewWords): ReviewWords {
  const ids = Object.keys(words)
  if (ids.length <= MAX_REVIEW_WORDS) return words
  const at = (id: string): string => words[id]?.at ?? ''
  const newestFirst = ids.toSorted((x, y) => (at(x) !== at(y) ? (at(x) > at(y) ? -1 : 1) : x < y ? -1 : x > y ? 1 : 0))
  const out: Record<string, StoredWord> = {}
  for (const id of newestFirst.slice(0, MAX_REVIEW_WORDS).toSorted()) {
    const word = words[id]
    if (word !== undefined) out[id] = word
  }
  return out
}

export function mergeWords(a: ReviewWords, b: ReviewWords): ReviewWords {
  const out: Record<string, StoredWord> = { ...a }
  for (const [id, word] of Object.entries(b)) {
    const have = out[id]
    out[id] = have === undefined ? word : mergeWord(have, word)
  }
  return capWords(out)
}

/** The card a dictionary word starts with. */
export const wordCardOf = (id: string): string => `${id}:recognise`
