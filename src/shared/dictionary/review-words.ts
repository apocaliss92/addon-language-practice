/**
 * The dictionary words a learner put in review. A word of ours is in the lessons, so its card needs only
 * the item id; a dictionary word is in no module the phone holds, so what its card shows (the word, its
 * meaning, part of speech and gender) is kept with the progress, under the word's stable dictionary id.
 * The card itself is an ordinary card, `<id>:recognise`, in the card shards like any other.
 *
 * The list is a stored value of its own (like the mistakes list): it changes rarely, and the head is
 * written on every answer. Two copies merge per word by the later `at`, as a whole; a list past the bound
 * is cut the same way everywhere, the oldest first. A card whose word was cut has nothing to show and is
 * not offered for review.
 *
 * A word taken out of review leaves a marker under its id (`{ removed: true, at }`): a marker outlives a
 * merge, so a copy that still holds the word cannot bring it back. `at` is "last changed": a change is
 * always dated after the entry it replaces (`changedAt`), so a phone whose clock is slow cannot lose to
 * the addition it saw. The card stays in the card shards, hidden while its word is out, so adding the
 * word again continues its history. Markers have a bound of their own; one cut for age is only a risk for
 * a copy that has not synced since before that removal.
 */
import { z } from 'zod'
import { GenderSchema } from '../content/item.js'
import { DICT_POS, isDictionaryId } from './ids.js'

/** Words in review at most (markers of removed words are counted apart). With the longest id and texts one entry is about 570 bytes: the value stays under the 256 KB one stored value may have. */
export const MAX_REVIEW_WORDS = 400
/** Markers of removed words kept at most; one is about 110 bytes with the longest id. */
export const MAX_REMOVED_WORDS = 100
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

const AtSchema = z.string().min(1).max(40)

export const LiveWordSchema = ReviewWordSchema.extend({
  /** When the learner added it (or last changed it); the later one wins a merge. */
  at: AtSchema,
})
export type LiveWord = z.infer<typeof LiveWordSchema>

/** A word taken out of review. It carries no text: the id is enough, and adding the word again takes the texts from its page. */
export const RemovedWordSchema = z.object({ removed: z.literal(true), at: AtSchema })
export type RemovedWord = z.infer<typeof RemovedWordSchema>

/**
 * The marker is tried first: an entry that says `removed` is a marker whatever else it carries. Read the
 * other way round, the flag would be stripped and the removal stored as an addition dated later, which
 * then beats every other copy.
 */
export const StoredWordSchema = z.union([RemovedWordSchema, LiveWordSchema])
export type StoredWord = z.infer<typeof StoredWordSchema>
export type ReviewWords = Readonly<Record<string, StoredWord>>

export const isLiveWord = (word: StoredWord): word is LiveWord => !('removed' in word)

/** The words in review: what every reader shows and counts. */
export function liveWords(words: ReviewWords): Readonly<Record<string, LiveWord>> {
  const out: Record<string, LiveWord> = {}
  for (const [id, word] of Object.entries(words)) if (isLiveWord(word)) out[id] = word
  return out
}

/** The date of a change to an entry: now, and never before the entry it replaces (one millisecond after it at least). */
export function changedAt(previous: StoredWord | undefined, now: Date): string {
  const before = previous === undefined ? Number.NaN : Date.parse(previous.at)
  return new Date(Number.isNaN(before) ? now.getTime() : Math.max(now.getTime(), before + 1)).toISOString()
}

const WordIdSchema = z.string().min(1).max(100).refine(isDictionaryId, 'a dictionary word id')

export const ReviewWordsSchema = z.record(WordIdSchema, StoredWordSchema).refine((words) => Object.keys(words).length <= MAX_REVIEW_WORDS + MAX_REMOVED_WORDS, 'too many words')

/** The later addition wins as a whole; two of the same instant keep the one whose text sorts first, so every copy picks the same. */
export function mergeWord(a: StoredWord, b: StoredWord): StoredWord {
  if (a.at !== b.at) return a.at > b.at ? a : b
  return JSON.stringify(a) <= JSON.stringify(b) ? a : b
}

/**
 * At most `MAX_REVIEW_WORDS` words in review and `MAX_REMOVED_WORDS` markers: of each the oldest go first,
 * then by id, a total order every copy cuts the same way. The result lists its ids in order.
 */
export function capWords(words: ReviewWords): ReviewWords {
  const ids = Object.keys(words)
  const live = ids.filter((id) => words[id] !== undefined && isLiveWord(words[id]))
  if (live.length <= MAX_REVIEW_WORDS && ids.length - live.length <= MAX_REMOVED_WORDS) return words
  const liveIds = new Set(live)
  const at = (id: string): string => words[id]?.at ?? ''
  const newest = (group: readonly string[], max: number): string[] => group.toSorted((x, y) => (at(x) !== at(y) ? (at(x) > at(y) ? -1 : 1) : x < y ? -1 : x > y ? 1 : 0)).slice(0, max)
  const out: Record<string, StoredWord> = {}
  for (const id of [...newest(live, MAX_REVIEW_WORDS), ...newest(ids.filter((id) => !liveIds.has(id)), MAX_REMOVED_WORDS)].toSorted()) {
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

/** The dictionary word a card belongs to (`wd.de.fahren.v.1:recognise`), or null for a card of one of our items. */
export function wordOfCard(cardId: string): string | null {
  const cut = cardId.lastIndexOf(':')
  const id = cut === -1 ? cardId : cardId.slice(0, cut)
  return isDictionaryId(id) ? id : null
}
