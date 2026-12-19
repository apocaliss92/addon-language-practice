/**
 * FSRS (Free Spaced Repetition Scheduler), version 5 parameter set, as a small pure module.
 *
 * Memory is two numbers per card: stability S (days for recall to fall to 90%) and difficulty D
 * (1..10). Recall after `t` days is `R = (1 + FACTOR * t / S) ^ DECAY`; a review moves S and D by
 * the 19 weights below, and the next due date is the interval at which R falls to the requested
 * retention. Nothing here reads the clock or mutates its input: the caller passes `now`.
 *
 * Source of the formulas: the open FSRS specification (MIT licensed reference implementations);
 * the default weights are its published defaults. Weights are not tuned per user in v1.
 */

export const DEFAULT_WEIGHTS: readonly number[] = [
  0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575, 0.1192, 1.01925,
  1.9395, 0.11, 0.29605, 2.2698, 0.2315, 2.9898, 0.51655, 0.6621,
]

const DECAY = -0.5
const FACTOR = 19 / 81
const MS_PER_DAY = 86_400_000
/** How soon a failed card comes back: inside the same session. */
const AGAIN_DELAY_MS = 10 * 60 * 1000
export const DEFAULT_RETENTION = 0.9
const MAX_INTERVAL_DAYS = 365

export const RATING = { again: 1, hard: 2, good: 3, easy: 4 } as const
export type Rating = 1 | 2 | 3 | 4

export type CardState = 'new' | 'review' | 'relearning'

export interface FsrsCard {
  readonly due: Date
  /** Days for recall to fall to 90%. */
  readonly stability: number
  /** 1 (easy) .. 10 (hard). */
  readonly difficulty: number
  readonly reps: number
  readonly lapses: number
  readonly lastReview: Date | null
  readonly state: CardState
}

function w(index: number): number {
  return DEFAULT_WEIGHTS[index] ?? 0
}

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value))

/** Probability of recall after `elapsedDays` for a memory of the given stability. */
export function forgettingCurve(elapsedDays: number, stability: number): number {
  return (1 + (FACTOR * elapsedDays) / stability) ** DECAY
}

/** Days until recall falls to `retention`. */
export function intervalDays(stability: number, retention: number = DEFAULT_RETENTION): number {
  return (stability / FACTOR) * (retention ** (1 / DECAY) - 1)
}

export function newCard(now: Date): FsrsCard {
  return { due: now, stability: 0, difficulty: 0, reps: 0, lapses: 0, lastReview: null, state: 'new' }
}

function initialStability(rating: Rating): number {
  return Math.max(w(rating - 1), 0.1)
}

function initialDifficulty(rating: Rating): number {
  return clamp(w(4) - Math.exp(w(5) * (rating - 1)) + 1, 1, 10)
}

function nextDifficulty(difficulty: number, rating: Rating): number {
  const delta = -w(6) * (rating - 3)
  const stepped = difficulty + (delta * (10 - difficulty)) / 9
  // Mean reversion toward the difficulty of a first "Easy" review.
  return clamp(w(7) * initialDifficulty(RATING.easy) + (1 - w(7)) * stepped, 1, 10)
}

function recallStability(card: FsrsCard, retrievability: number, rating: Rating): number {
  const hardPenalty = rating === RATING.hard ? w(15) : 1
  const easyBonus = rating === RATING.easy ? w(16) : 1
  const growth =
    Math.exp(w(8)) *
    (11 - card.difficulty) *
    card.stability ** -w(9) *
    (Math.exp((1 - retrievability) * w(10)) - 1)
  return card.stability * (1 + growth * hardPenalty * easyBonus)
}

function forgetStability(card: FsrsCard, retrievability: number): number {
  const next =
    w(11) *
    card.difficulty ** -w(12) *
    ((card.stability + 1) ** w(13) - 1) *
    Math.exp((1 - retrievability) * w(14))
  return Math.min(next, card.stability)
}

function sameDayStability(stability: number, rating: Rating): number {
  return stability * Math.exp(w(17) * (rating - 3 + w(18)))
}

/**
 * The card after one review at `now`. Pure: `card` is not changed. A first review sets the memory
 * from the rating; a later one grows the stability on a pass (more for Easy, less for Hard) and
 * shrinks it on Again, which also counts a lapse and brings the card back within minutes.
 */
export function reviewCard(card: FsrsCard, rating: Rating, now: Date): FsrsCard {
  const reps = card.reps + 1
  if (card.lastReview === null) {
    const stability = initialStability(rating)
    const difficulty = initialDifficulty(rating)
    return schedule({ ...card, stability, difficulty, reps, lastReview: now }, now, rating === RATING.again)
  }
  const elapsed = Math.max(0, (now.getTime() - card.lastReview.getTime()) / MS_PER_DAY)
  const retrievability = forgettingCurve(elapsed, card.stability)
  const difficulty = nextDifficulty(card.difficulty, rating)
  const failed = rating === RATING.again
  let stability: number
  if (elapsed < 1) stability = Math.max(sameDayStability(card.stability, rating), 0.1)
  else if (failed) stability = Math.max(forgetStability(card, retrievability), 0.1)
  else stability = recallStability(card, retrievability, rating)
  const lapses = failed ? card.lapses + 1 : card.lapses
  return schedule({ ...card, stability, difficulty, reps, lapses, lastReview: now }, now, failed)
}

function schedule(card: FsrsCard, now: Date, failed: boolean): FsrsCard {
  if (failed) {
    return { ...card, state: 'relearning', due: new Date(now.getTime() + AGAIN_DELAY_MS) }
  }
  const days = clamp(Math.round(intervalDays(card.stability)), 1, MAX_INTERVAL_DAYS)
  return { ...card, state: 'review', due: new Date(now.getTime() + days * MS_PER_DAY) }
}

/** The cards to study now: new ones and those whose due date has passed, most overdue first. */
export function dueCards<T extends { readonly due: Date }>(cards: readonly T[], now: Date): readonly T[] {
  return cards
    .filter((card) => card.due.getTime() <= now.getTime())
    .toSorted((a, b) => a.due.getTime() - b.due.getTime())
}
