/**
 * Cards as they are kept on the phone and on the hub: per shard, `{ "<itemId>": [ tuple, … ] }`, one tuple
 * per facet, no field names. A tuple is
 * `[facet, dueMinutes, stability, difficulty, reps, lapses, minutesSinceLastReview | null, state]` where
 * `facet` indexes `FACETS` (-1 = the whole key was the card id, it has no known facet), `dueMinutes` counts
 * minutes from 2020-01-01 UTC (the time of day is kept) and the last review is the number of minutes before
 * `due`. This holds exactly what `canonicalCard` produces, so reading back gives the same card.
 */
import { canonicalCard, type StoredCard } from './progress.js'
import { FACETS, cardItemOf, isFacet } from './shard.js'

const EPOCH_MS = Date.UTC(2020, 0, 1)
const MINUTE_MS = 60_000
const STATES: readonly StoredCard['state'][] = ['new', 'review', 'relearning']
const NO_FACET = -1

type Tuple = readonly [number, number, number, number, number, number, number | null, number]

const minutesOf = (iso: string): number => Math.round((Date.parse(iso) - EPOCH_MS) / MINUTE_MS)
const isoOf = (minutes: number): string => new Date(EPOCH_MS + minutes * MINUTE_MS).toISOString()

function tupleOf(cardId: string, card: StoredCard): Tuple {
  const item = cardItemOf(cardId)
  const facet = item === cardId ? NO_FACET : FACETS.findIndex((facet) => facet === cardId.slice(item.length + 1))
  const due = minutesOf(card.due)
  return [facet, due, card.stability, card.difficulty, card.reps, card.lapses, card.lastReview === null ? null : due - minutesOf(card.lastReview), STATES.indexOf(card.state)]
}

/** One shard's cards (by card id) as its stored text. */
export function encodeCardShard(cards: Readonly<Record<string, StoredCard>>): string {
  const byItem: Record<string, Tuple[]> = {}
  for (const [id, card] of Object.entries(cards)) {
    const key = cardItemOf(id)
    ;(byItem[key] ??= []).push(tupleOf(id, card))
  }
  return JSON.stringify(byItem)
}

const isInt = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value)
const isNum = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

function cardOf(item: string, tuple: unknown): { readonly id: string; readonly card: StoredCard } | null {
  if (!Array.isArray(tuple) || tuple.length !== 8) return null
  const [facet, due, stability, difficulty, reps, lapses, since, state] = tuple
  if (!isInt(facet) || !isInt(due) || !isNum(stability) || !isNum(difficulty) || !isInt(reps) || !isInt(lapses) || !isInt(state)) return null
  if (since !== null && !isInt(since)) return null
  const facetName = facet === NO_FACET ? null : FACETS[facet]
  const kind = STATES[state]
  if ((facet !== NO_FACET && facetName === undefined) || kind === undefined) return null
  const id = facetName === null ? item : `${item}:${facetName}`
  if (facetName === null && isFacet(item.slice(item.lastIndexOf(':') + 1))) return null
  return {
    id,
    card: canonicalCard({ due: isoOf(due), stability, difficulty, reps, lapses, lastReview: since === null ? null : isoOf(due - since), state: kind }),
  }
}

export interface DecodedCards {
  readonly cards: Record<string, StoredCard>
  /** Entries that could not be read and were left out. */
  readonly dropped: number
}

/** A shard's stored text back as cards; whatever cannot be read is left out and counted, never guessed. */
export function decodeCardShard(text: string): DecodedCards {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return { cards: {}, dropped: 1 }
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return { cards: {}, dropped: 1 }
  const cards: Record<string, StoredCard> = {}
  let dropped = 0
  for (const [item, tuples] of Object.entries(value)) {
    if (!Array.isArray(tuples)) {
      dropped += 1
      continue
    }
    for (const tuple of tuples) {
      const read = cardOf(item, tuple)
      if (read === null) dropped += 1
      else cards[read.id] = read.card
    }
  }
  return { cards, dropped }
}
