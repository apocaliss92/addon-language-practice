import { RATING, type Rating } from '../../../shared/fsrs.js'
import type { ActivityId } from '../../../shared/content-schema.js'
import { splitPair } from '../../../shared/content/common.js'
import { makesForms } from '../../../shared/forms/form-cards.js'
import { completeReview, isCardShown, reviewWord, type Progress } from '../../../shared/progress.js'
import type { VoiceStatus } from '../voice/status.js'
import { activitiesOf, activityOf, activityStates, type UnavailableReason } from '../today/activities.js'
import { isDueOn } from '../today/due.js'
import { intervalOf, intervalsOf, type CardIntervals } from '../today/intervals.js'
import { markerText } from '../../../shared/markers.js'
import { standingsOf } from '../today/mistakes.js'
import { rankOf } from '../today/plan.js'
import type { PoolExercise } from '../today/pool.js'
import type { Turn } from '../today/run.js'

/**
 * Free training of a card. A card that is due is rated as the daily review rates it and gets the daily review's marker (`c/<id>`),
 * so today's plan counts it done. A card that is NOT due keeps its date when it is rated Hard, Yes or Immediately:
 * training it again must not push its next review away; the day only counts as practised. Rated No it is forgotten, so it is
 * scheduled again like any card that was forgotten.
 */
export function trainCard(progress: Progress, cardId: string, rating: Rating, now: Date, zone: string, day: string): Progress {
  const card = progress.cards[cardId]
  if (card === undefined) return progress
  if (isDueOn(card, day, zone)) {
    const marker = markerText({ kind: 'card', id: cardId, run: 0 })
    return completeReview(reviewWord(progress, cardId, rating, now, zone), day, marker === null ? [] : [marker], now)
  }
  if (rating === RATING.again) return reviewWord(progress, cardId, rating, now, zone)
  return completeReview(progress, day, [], now)
}

/** What the four buttons promise: for a card not due, the time it has left (nothing moves), except No. */
export function ratingIntervals(progress: Progress, cardId: string, now: Date, zone: string, day: string): CardIntervals | null {
  const real = intervalsOf(progress, cardId, now)
  const card = progress.cards[cardId]
  if (real === null || card === undefined || isDueOn(card, day, zone)) return real
  const left = intervalOf(Math.max(0, Date.parse(card.due) - now.getTime()))
  return { again: real.again, hard: left, good: left, easy: left }
}

const byDue = (progress: Progress) => (a: string, b: string): number => Date.parse(progress.cards[a]?.due ?? '') - Date.parse(progress.cards[b]?.due ?? '') || (a < b ? -1 : 1)

/** The cards of the words on the phone: the due ones first (most overdue first), then the rest by the soonest due. The card of a dictionary word taken out of review is not one of them. */
export function cardTurns(progress: Progress, cardIds: ReadonlySet<string>, day: string, zone: string): readonly Turn[] {
  const mine = Object.keys(progress.cards).filter((id) => cardIds.has(id) && isCardShown(progress, id))
  const isDue = (id: string): boolean => {
    const card = progress.cards[id]
    return card !== undefined && isDueOn(card, day, zone)
  }
  const ordered = [...mine.filter(isDue).toSorted(byDue(progress)), ...mine.filter((id) => !isDue(id)).toSorted(byDue(progress))]
  return ordered.map((id): Turn => ({ kind: 'card', id, group: 'free', again: false }))
}

/** The ways to train that exercises can be asked in. Cards is the other one. */
export type ExerciseMode = 'listening' | 'writing' | 'speaking' | 'sentences' | 'forms'
export type TrainingMode = 'cards' | ExerciseMode

const ACTIVITY_OF_MODE: Readonly<Record<Exclude<ExerciseMode, 'forms'>, ActivityId>> = { listening: 'listening', writing: 'writing', speaking: 'speaking', sentences: 'sentences' }

/** The forms are a way to train of their own, whatever they are written with: Writing does not hold them, and the daily review has no such activity. */
function isOfMode(mode: ExerciseMode, entry: PoolExercise): boolean {
  const isForm = entry.made === 'form'
  return mode === 'forms' ? isForm : !isForm && activityOf(entry.exercise) === ACTIVITY_OF_MODE[mode]
}

/** Exercises of one mode: only what the learner has met, the mistakes first, the rest in a day's order that does not change within the day. */
export function exerciseTurns(mode: ExerciseMode, pool: readonly PoolExercise[], progress: Progress, day: string, pair: string): readonly Turn[] {
  const mine = pool.filter((p) => isOfMode(mode, p))
  const standings = standingsOf(progress, mine, nextDay(day))
  const seen = mine.filter((p) => standings.get(p.exercise.id)?.seen === true)
  const seed = `${pair}|${day}|free`
  const rank = (p: PoolExercise): number => rankOf(seed, p.exercise.id)
  const isMistake = (p: PoolExercise): boolean => standings.get(p.exercise.id)?.mistake === true
  const ordered = [...seen.filter(isMistake).toSorted((a, b) => rank(a) - rank(b)), ...seen.filter((p) => !isMistake(p)).toSorted((a, b) => rank(a) - rank(b))]
  return ordered.map((p): Turn => ({ kind: 'exercise', id: p.exercise.id, group: 'free', again: false }))
}

/** The day after a local day key: free training reads today's own answers (the plan does not). */
export function nextDay(day: string): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10)
}

export interface ModeState {
  readonly id: TrainingMode
  readonly reason: UnavailableReason | null
}

/** The modes a pair has, in the order the screen shows them, each with the true reason when this phone cannot run it. */
export function modeStates(voice: VoiceStatus, pair: string): readonly ModeState[] {
  const states = activityStates(voice)
  const reason = (id: ActivityId): UnavailableReason | null => states.find((s) => s.id === id)?.reason ?? null
  const modes: readonly ModeState[] = [{ id: 'cards', reason: null }, { id: 'listening', reason: reason('listening') }, { id: 'writing', reason: reason('writing') }, { id: 'speaking', reason: reason('speaking') }]
  const sentences: readonly ModeState[] = activitiesOf(pair).includes('sentences') ? [{ id: 'sentences', reason: null }] : []
  const forms: readonly ModeState[] = makesForms(splitPair(pair)?.to ?? null) ? [{ id: 'forms', reason: null }] : []
  return [...modes, ...sentences, ...forms]
}
