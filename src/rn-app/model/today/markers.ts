import { MAX_ID_LENGTH } from '../../../shared/progress.js'

/**
 * What the daily review writes into `daily[day]`, one id per entry done: the way it ended, then the run of the
 * lesson the exercise belongs to (so a later lesson run outranks an older review), then the id.
 * `r3/ex-id` = exercise answered right while its lesson was at run 3; a card is `c/<card id>` (rated, how it went is the scheduler's).
 */
export type MarkerKind = 'right' | 'wrong' | 'skipped' | 'ungraded' | 'card' | 'trainedRight' | 'trainedWrong'

/** Free training writes `R<run>/id` (right) and `W<run>/id` (wrong): only the mistakes list reads them; the plan, the stats and the idiom of the day do not. */
export function isReviewMarker(marker: Marker): boolean {
  return marker.kind !== 'trainedRight' && marker.kind !== 'trainedWrong'
}

export interface Marker {
  readonly kind: MarkerKind
  /** The id of the exercise, or of the card. */
  readonly id: string
  /** The lesson run the exercise was at; 0 for a card. */
  readonly run: number
}

const LETTER: Readonly<Record<MarkerKind, string>> = { right: 'r', wrong: 'w', skipped: 's', ungraded: 'u', card: 'c', trainedRight: 'R', trainedWrong: 'W' }
const KIND_OF: Readonly<Record<string, MarkerKind>> = { r: 'right', w: 'wrong', s: 'skipped', u: 'ungraded', c: 'card', R: 'trainedRight', W: 'trainedWrong' }

/** The stored id of one entry, or null when it would not fit the 100 characters a daily id may have (the entry is then simply not remembered). */
export function markerText(marker: Marker): string | null {
  const text = marker.kind === 'card' ? `c/${marker.id}` : `${LETTER[marker.kind]}${marker.run}/${marker.id}`
  return text.length <= MAX_ID_LENGTH ? text : null
}

export function parseMarker(text: string): Marker | null {
  const slash = text.indexOf('/')
  if (slash < 1) return null
  const head = text.slice(0, slash)
  const kind = KIND_OF[head.slice(0, 1)]
  if (kind === undefined) return null
  const id = text.slice(slash + 1)
  if (id === '') return null
  if (kind === 'card') return head === 'c' ? { kind, id, run: 0 } : null
  const run = /^\d+$/.test(head.slice(1)) ? Number(head.slice(1)) : -1
  return run < 0 ? null : { kind, id, run }
}

/** The markers of one day's ids; anything that is not a marker (an older block id) is left out. */
export function markersOf(ids: readonly string[] | undefined): readonly Marker[] {
  return (ids ?? []).flatMap((text) => {
    const marker = parseMarker(text)
    return marker === null ? [] : [marker]
  })
}
