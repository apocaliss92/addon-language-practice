/**
 * Progress written against the ids of an older content version is moved once to the new ids. The map is
 * committed with the content (`content/<pair>/id-map.json`, checked by the validator against the live
 * ids) and applied wherever a stored progress is read, so a phone, the hub's store and a merge all see
 * the same new ids. Applying it twice changes nothing: a new id is never also an old one.
 */
import enIt from '../../content/en-it/id-map.json'
import { IdMapSchema, type IdMap } from './content/catalog.js'
import { laterCard, mergeLessonRecords, type LessonRecord, type Progress, type StoredCard } from './progress.js'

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
    const renamed: LessonRecord = { ...record, outcomes }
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
