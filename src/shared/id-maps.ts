/**
 * Progress written against the ids of an older content version is moved once to the new ids. The map is
 * committed with the content (`content/<pair>/id-map.json`, checked by the validator against the live
 * ids) and applied wherever a stored progress is read, so a phone, the hub's store and a merge all see
 * the same new ids. Applying it twice changes nothing: a new id is never also an old one.
 */
import enIt from '../../content/en-it/id-map.json'
import { IdMapSchema, type IdMap } from './content/catalog.js'
import { laterCard, mergeLessonRecords, runScore, type LessonRecord, type Progress, type StoredCard } from './progress.js'

const MAPS: Readonly<Record<string, IdMap>> = { 'en-it': IdMapSchema.parse(enIt) }

/** The card an item is first learned as. */
export const recogniseCard = (itemId: string): string => `${itemId}:recognise`

export function idMapOf(pair: string): IdMap | null {
  return MAPS[pair] ?? null
}

/** A moved id, itself when the map does not know it, `null` when its counterpart is gone. */
function moved(table: Readonly<Record<string, string | null>>, id: string, wrap: (id: string) => string = (x) => x): string | null {
  if (!Object.hasOwn(table, id)) return id
  const to = table[id]
  return to === null || to === undefined ? null : wrap(to)
}

/**
 * The exercises a lesson had in the old content: the old ids whose new id is `<new lesson id>-<name>` (the
 * convention every exercise id of the content follows).
 */
function oldExercisesOf(map: IdMap, newLessonId: string): readonly string[] {
  return Object.entries(map.exercises).filter(([, next]) => next !== null && next.startsWith(`${newLessonId}-`)).map(([old]) => old)
}

/**
 * A lesson of the old content whose every exercise was answered is a finished lesson: the old content set
 * `finished` only on a repeat. It moves as finished with its old score, and its run starts again empty,
 * because the new lesson has more exercises than the answers it could carry over.
 */
function finishedInOldContent(record: LessonRecord, map: IdMap, newLessonId: string): LessonRecord | null {
  const old = oldExercisesOf(map, newLessonId)
  if (record.finished || old.length === 0 || !old.every((id) => record.outcomes[id] !== undefined)) return null
  const score = runScore(record, old)
  const best = record.best === null ? score : score === null ? record.best : Math.max(record.best, score)
  return { ...record, best, finished: true, run: record.run + 1, outcomes: {} }
}

export function applyIdMap(progress: Progress, map: IdMap | null): Progress {
  if (map === null) return progress
  const completed: Record<string, LessonRecord> = {}
  for (const [lessonId, record] of Object.entries(progress.completed)) {
    const id = moved(map.lessons, lessonId)
    if (id === null) continue
    const outcomes: LessonRecord['outcomes'] = {}
    for (const [exerciseId, outcome] of Object.entries(record.outcomes)) {
      const next = moved(map.exercises, exerciseId)
      if (next !== null) outcomes[next] = outcome
    }
    const renamed: LessonRecord = finishedInOldContent(record, map, id) ?? { ...record, outcomes }
    const have = completed[id]
    completed[id] = have === undefined ? renamed : mergeLessonRecords(have, renamed)
  }
  const cards: Record<string, StoredCard> = {}
  for (const [cardId, card] of Object.entries(progress.cards)) {
    const id = moved(map.words, cardId, recogniseCard)
    if (id === null) continue
    const have = cards[id]
    cards[id] = have === undefined ? card : laterCard(have, card)
  }
  return { ...progress, completed, cards }
}
