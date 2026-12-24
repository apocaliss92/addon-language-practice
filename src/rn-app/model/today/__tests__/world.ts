/** A small world for the specs of the daily review: a pool of exercises of one lesson, words with cards, and the helpers that answer them. */
import { emptyProgress, addWords, markExercise, completeReview, type LessonOutcome, type Progress, type StoredCard } from '../../../../shared/progress.js'
import type { ActivityId, Exercise, Level } from '../../../../shared/content-schema.js'
import { recogniseCard } from '../../../../shared/id-maps.js'
import { choice, fill, reading, listening } from '../../__tests__/make.js'
import type { PoolExercise } from '../pool.js'
import { markerText, type MarkerKind } from '../../../../shared/markers.js'

export const ZONE = 'UTC'
export const DAY = '2030-03-10'
export const NOON = new Date('2030-03-10T12:00:00Z')
export const PAIR = 'en-it'
export const ALL: readonly ActivityId[] = ['cards', 'writing', 'idioms', 'reading']

export const exerciseNamed = (n: number, items: string[] = []): Exercise => choice(`ex-${String(n).padStart(2, '0')}`, `Question ${n}`, ['a', 'b'], 0, items)

export function poolOfSize(count: number, level: Level = 'A1', lessonId = 'lesson-1'): readonly PoolExercise[] {
  return Array.from({ length: count }, (_, i) => ({ exercise: exerciseNamed(i + 1), lessonId, level }))
}

export const extraExercise = (exercise: Exercise, level: Level = 'A1', lessonId = 'lesson-1'): PoolExercise => ({ exercise, lessonId, level })
export { fill, reading, listening }

/** A progress in which the lesson has been answered: `outcomes` by exercise id, all at the given run. */
export function answered(outcomes: Readonly<Record<string, LessonOutcome>>, lessonId = 'lesson-1', now: Date = new Date('2030-03-01T10:00:00Z')): Progress {
  let progress = emptyProgress(PAIR, now)
  const ids = Object.keys(outcomes)
  for (const [id, outcome] of Object.entries(outcomes)) progress = markExercise(progress, lessonId, id, outcome, now, ZONE, ids)
  return progress
}

/** Cards for the given words, due at `due` (the date of a card is a plain field of the stored card). */
export function withCards(progress: Progress, wordIds: readonly string[], due: (index: number) => Date): Progress {
  const added = addWords(progress, wordIds.map((id) => ({ id: recogniseCard(id) })), new Date('2030-03-01T10:00:00Z'))
  const cards: Record<string, StoredCard> = { ...added.cards }
  wordIds.forEach((word, i) => {
    const card = cards[recogniseCard(word)]
    if (card !== undefined) cards[recogniseCard(word)] = { ...card, due: due(i).toISOString() }
  })
  return { ...added, cards }
}

export const cardIdsOf = (wordIds: readonly string[]): ReadonlySet<string> => new Set(wordIds.map(recogniseCard))

/** What answering one entry writes into the day: a marker per entry. */
export function done(progress: Progress, day: string, entries: readonly { readonly kind: MarkerKind; readonly id: string; readonly run?: number }[]): Progress {
  const texts = entries.flatMap((e) => {
    const text = markerText({ kind: e.kind, id: e.id, run: e.run ?? 0 })
    return text === null ? [] : [text]
  })
  return completeReview(progress, day, texts, NOON)
}
