import { RATING } from '../../../shared/fsrs.js'
import { dueAfter, type Progress } from '../../../shared/progress.js'

export type IntervalUnit = 'minutes' | 'hours' | 'days' | 'months'

/** How long until a card comes back, as the scheduler computed it. */
export interface Interval {
  readonly unit: IntervalUnit
  readonly n: number
}

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const MONTH = 30 * DAY

export function intervalOf(ms: number): Interval {
  if (ms < HOUR) return { unit: 'minutes', n: Math.max(1, Math.round(ms / MINUTE)) }
  if (ms < DAY) return { unit: 'hours', n: Math.max(1, Math.round(ms / HOUR)) }
  if (ms < 2 * MONTH) return { unit: 'days', n: Math.max(1, Math.round(ms / DAY)) }
  return { unit: 'months', n: Math.round(ms / MONTH) }
}

export interface CardIntervals {
  readonly again: Interval
  readonly hard: Interval
  readonly good: Interval
  readonly easy: Interval
}

/** The real next interval of each of the four answers for a card (the scheduler's, not a fixed text); null for a word without a card. */
export function intervalsOf(progress: Progress, wordId: string, now: Date): CardIntervals | null {
  const again = dueAfter(progress, wordId, RATING.again, now)
  const hard = dueAfter(progress, wordId, RATING.hard, now)
  const good = dueAfter(progress, wordId, RATING.good, now)
  const easy = dueAfter(progress, wordId, RATING.easy, now)
  if (again === null || hard === null || good === null || easy === null) return null
  const of = (due: Date): Interval => intervalOf(due.getTime() - now.getTime())
  return { again: of(again), hard: of(hard), good: of(good), easy: of(easy) }
}
