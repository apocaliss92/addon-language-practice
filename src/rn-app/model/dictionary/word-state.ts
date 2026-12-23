/** What a word page says about the review, the false friend of a word, and the page the phone can draw alone. */
import { foldWord } from '../../../shared/dictionary/fold.js'
import { FORM_KEYS, FalseFriendEntrySchema, type FalseFriend, type FalseFriendEntry, type Forms, type ReviewWord, type WordPage } from '../../../shared/dictionary/schema.js'
import { isDictionaryId } from '../../../shared/dictionary/ids.js'
import { wordCardOf } from '../../../shared/dictionary/review-words.js'
import { recogniseCard } from '../../../shared/id-maps.js'
import { addDictionaryWord, isWordInReview, type Progress } from '../../../shared/progress.js'
import { z } from 'zod'
import { strengthOf, type Strength } from '../review/strength.js'
import type { PhoneWord } from './search.js'

export type ReviewState =
  /** Nothing to offer: the hub gives no card for this word (a word of the known language, one no longer in use), or it is one of ours not met yet. */
  | { readonly kind: 'none' }
  | { readonly kind: 'add'; readonly word: ReviewWord }
  /** `removable` only for a dictionary word: one of ours is in review because a lesson taught it. */
  | { readonly kind: 'in'; readonly removable: boolean; readonly strength: Strength }

export function reviewStateOf(page: WordPage, progress: Progress): ReviewState {
  if (page.reviewWord !== null) {
    if (!isWordInReview(progress, page.id, page.reviewWord.term)) return { kind: 'add', word: page.reviewWord }
    return { kind: 'in', removable: true, strength: strengthOf(progress.cards[wordCardOf(page.id)]) }
  }
  const key = page.reviewKeys.find((id) => progress.cards[id] !== undefined)
  return key === undefined ? { kind: 'none' } : { kind: 'in', removable: false, strength: strengthOf(progress.cards[key]) }
}

export type AddToReview = { readonly ok: true; readonly progress: Progress } | { readonly ok: false; readonly reason: 'full' | 'no-card' }

/** The progress with the page's word in review, or why it cannot be added. */
export function addToReview(progress: Progress, page: WordPage, now: Date): AddToReview {
  if (page.reviewWord === null) return { ok: false, reason: 'no-card' }
  const added = addDictionaryWord(progress, page.id, page.reviewWord, now)
  if (added.ok) return added
  return { ok: false, reason: added.reason === 'full' ? 'full' : 'no-card' }
}

/** The false friend of a word of the learned language (capitals and accents aside), or null. */
export function falseFriendOf<F extends { readonly word: string }>(entries: readonly F[], term: string): F | null {
  const fold = foldWord(term)
  return entries.find((entry) => foldWord(entry.word) === fold) ?? null
}

export interface FalseFriendWarning {
  readonly word: string
  readonly looksLike: string
  readonly means: string
  readonly said: string
  /** Only for a doubtful one: where the two words do overlap, in the language of the screen (English when the screen's is neither). */
  readonly note: string | null
}

export function warningOf(entry: FalseFriend, uiLang: string): FalseFriendWarning {
  const note = entry.doubt === true ? entry.note : undefined
  return { word: entry.word, looksLike: entry.looksLike, means: entry.means, said: entry.said, note: note === undefined ? null : uiLang === 'it' ? note.it : note.en }
}

export interface FormLine {
  readonly key: (typeof FORM_KEYS)[number]
  readonly value: string
}

/** The forms an entry has, in the order of the page. */
export function formLinesOf(forms: Forms): readonly FormLine[] {
  return FORM_KEYS.flatMap((key): FormLine[] => {
    const value = forms[key]
    return value === undefined ? [] : [{ key, value }]
  })
}

/**
 * The page of a word from what the phone holds, for when the hub cannot be asked: one of the lessons' words,
 * or a dictionary word in review (with its stored text as `reviewWord`, so it can still be taken out). Null
 * for a word the phone does not hold.
 */
export function phonePage(words: readonly PhoneWord[], id: string): WordPage | null {
  const word = words.find((w) => w.id === id)
  if (word === undefined) return null
  const kept = isDictionaryId(id)
  const reviewWord: ReviewWord | null = kept ? { term: word.head, meaning: word.gloss, ...(word.pos === null ? {} : { pos: word.pos }), ...(word.genders[0] === undefined ? {} : { gender: word.genders[0] }) } : null
  return { id, source: word.source, lang: word.lang, head: word.head, pos: word.pos, genders: [...word.genders], forms: {}, senses: [{ gloss: null, translations: [word.gloss] }], item: null, level: word.level, examples: [...word.examples], reviewKeys: [kept ? wordCardOf(id) : recogniseCard(id)], reviewWord, more: [], idioms: [], falseFriend: null, credit: null }
}

const StoredFriendsSchema = z.object({ pair: z.string(), entries: z.array(FalseFriendEntrySchema) })

/** Where the phone keeps the false friends of a pair: one value per pair, so changing course never drops the list of the other. */
export const friendsKey = (pair: string): string => `false-friends:${pair}`

/** The false friends of a pair as the phone keeps them (under `friendsKey`): a review card warns without the hub. */
export const friendsText = (pair: string, entries: readonly FalseFriendEntry[]): string => JSON.stringify({ pair, entries })

/** The kept list, or null when there is none for this pair or it cannot be read. */
export function storedFriendsOf(text: string | null, pair: string): readonly FalseFriendEntry[] | null {
  if (text === null) return null
  try {
    const read = StoredFriendsSchema.safeParse(JSON.parse(text))
    return read.success && read.data.pair === pair ? read.data.entries : null
  } catch {
    return null
  }
}

/** Whether a search hit is already in the learner's review: one of ours by its card, a dictionary word by its stored word. */
export function isHitInReview(progress: Progress, hit: { readonly id: string; readonly source: string; readonly head: string }): boolean {
  return hit.source === 'own' ? progress.cards[recogniseCard(hit.id)] !== undefined : isWordInReview(progress, hit.id, hit.head)
}

/** The false friends that answer what is typed (capitals and accents aside): in the word, its look-alike or its meaning. Everything when nothing is typed. */
export function filterFriends<F extends FalseFriend>(entries: readonly F[], query: string): readonly F[] {
  const needle = foldWord(query)
  if (needle === '') return entries
  return entries.filter((entry) => [entry.word, entry.looksLike, entry.means].some((text) => foldWord(text).includes(needle)))
}
