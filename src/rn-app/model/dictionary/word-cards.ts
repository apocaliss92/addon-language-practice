import { PLAIN_POS, type Language, type LessonItem, type Level } from '../../../shared/content-schema.js'
import { liveWords, wordCardOf, type LiveWord } from '../../../shared/dictionary/review-words.js'
import type { Progress } from '../../../shared/progress.js'
import type { CardView } from '../level-flow.js'
import { strengthOf } from '../review/strength.js'
import type { WordRow } from '../review/words.js'

const isPlain = (pos: string): pos is (typeof PLAIN_POS)[number] => PLAIN_POS.some((plain) => plain === pos)

/**
 * A dictionary word as the card draws a lesson word. The progress keeps the term, the meaning, the part of
 * speech and the gender, nothing else: there is no example and no plural to show. A part of speech the
 * lessons do not have (an article, a name) is a plain word. `level` is not shown on a card; a dictionary
 * word has none, so the caller's is used to fill the field.
 */
function itemOf(id: string, word: LiveWord, level: Level): LessonItem {
  const base = { id, term: word.term, meaning: word.meaning, level, examples: [] }
  if (word.pos === 'noun') return { ...base, kind: 'word', pos: 'noun', ...(word.gender === undefined ? {} : { gender: word.gender }) }
  if (word.pos === 'verb' || word.pos === 'adjective') return { ...base, kind: 'word', pos: word.pos }
  if (word.pos === 'phrase') return { ...base, kind: 'phrase' }
  return { ...base, kind: 'word', pos: word.pos !== undefined && isPlain(word.pos) ? word.pos : 'other' }
}

/** The review cards of the dictionary words in review, by card id. A word taken out of review, or cut from the list, has none. */
export function dictionaryCards(progress: Progress, language: Language, level: Level): ReadonlyMap<string, CardView> {
  return new Map(Object.entries(liveWords(progress.words)).map(([id, word]): [string, CardView] => [wordCardOf(id), { item: itemOf(id, word, level), language }]))
}

/** The cards of the daily plan: the lessons', and the dictionary words in review once the progress and the learned language are known (no module holds those). */
export function planCards(lessonCards: ReadonlyMap<string, CardView>, progress: Progress | null, learned: Language | null, level: Level): ReadonlyMap<string, CardView> {
  return progress === null || learned === null ? lessonCards : new Map([...lessonCards, ...dictionaryCards(progress, learned, level)])
}

/** The dictionary words in review as rows of the learner's word list, under one heading (`unit`), with how well each is known. */
export function dictionaryWordRows(progress: Progress, language: Language, level: Level, unit: string): readonly WordRow[] {
  return [...dictionaryCards(progress, language, level)].map(([cardId, card]): WordRow => ({ id: card.item.id, cardId, item: card.item, language, unit, strength: strengthOf(progress.cards[cardId]) }))
}
