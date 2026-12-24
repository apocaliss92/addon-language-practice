import { levelIndex, type ActivityId } from '../../../shared/content-schema.js'
import { recogniseCard } from '../../../shared/id-maps.js'
import { isCardShown, type Progress, type ReviewMinutes } from '../../../shared/progress.js'
import { activityOf } from './activities.js'
import { isDueOn } from './due.js'
import { markersOf, type Marker } from '../../../shared/markers.js'
import { standingsOf } from './mistakes.js'
import type { PoolExercise } from './pool.js'

/** How many entries a review of each length holds, when there is enough to fill it. */
export const PLAN_SIZE: Readonly<Record<ReviewMinutes, number>> = { 5: 14, 10: 28, 15: 42 }
/** Cards that are due take at most this many places, in every length. */
export const DUE_LIMIT = 10
/** An idiom is not asked again within this many days, unless one of its cards is due. */
export const IDIOM_PAUSE_DAYS = 30
/** Reading starts at this level: before it the passages are not within reach. */
const READING_FROM = levelIndex('A2')

export type GroupId = 'due' | 'mistakes' | 'rest'

export interface PlanEntry {
  readonly kind: 'card' | 'exercise'
  /** The card id, or the exercise id. */
  readonly id: string
  /** Done today, on this phone or another: it stays in the plan, counted. */
  readonly done: boolean
}

export interface PlanGroup {
  readonly id: GroupId
  readonly entries: readonly PlanEntry[]
}

export interface Plan {
  readonly groups: readonly PlanGroup[]
  readonly total: number
  readonly done: number
}

export interface PlanInput {
  readonly progress: Progress
  readonly pool: readonly PoolExercise[]
  /** The cards that can be shown (their item is in the content on the phone). */
  readonly cardIds: ReadonlySet<string>
  /** The local day, `YYYY-MM-DD`. */
  readonly day: string
  readonly zone: string
  readonly minutes: ReviewMinutes
  /** The activities that are on AND can run on this phone. */
  readonly activities: readonly ActivityId[]
}

/** A stable number for a text (FNV-1a): the order of the not-yet-asked is a sort on it, so it does not move when others leave. */
export function rankOf(seed: string, id: string): number {
  let hash = 2166136261
  for (const char of `${seed}|${id}`) hash = Math.imul(hash ^ (char.codePointAt(0) ?? 0), 16777619) >>> 0
  return hash
}

const byRank = (seed: string) => (a: string, b: string): number => rankOf(seed, a) - rankOf(seed, b) || (a < b ? -1 : 1)

const daysBetween = (from: string, to: string): number => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000)

function entriesOf(kind: PlanEntry['kind'], done: readonly string[], rest: readonly string[]): readonly PlanEntry[] {
  return [...done.map((id): PlanEntry => ({ kind, id, done: true })), ...rest.map((id): PlanEntry => ({ kind, id, done: false }))]
}

function dueCardIds(input: PlanInput, doneCards: ReadonlySet<string>): readonly string[] {
  const due = Object.entries(input.progress.cards)
    // A card of a dictionary word that was taken out of review is kept and hidden: it is never asked (`isCardShown`).
    .filter(([id, card]) => input.cardIds.has(id) && isCardShown(input.progress, id) && !doneCards.has(id) && isDueOn(card, input.day, input.zone))
    .toSorted(([ia, a], [ib, b]) => Date.parse(a.due) - Date.parse(b.due) || (ia < ib ? -1 : 1))
  return due.map(([id]) => id)
}

/** Idioms asked on a day in the pause window before today. */
function recentIdioms(progress: Progress, day: string): ReadonlySet<string> {
  const recent = new Set<string>()
  for (const [past, ids] of Object.entries(progress.daily)) {
    const age = daysBetween(past, day)
    if (age < 1 || age > IDIOM_PAUSE_DAYS) continue
    for (const marker of markersOf(ids)) if (marker.kind !== 'card') recent.add(marker.id)
  }
  return recent
}

function isDueItem(progress: Progress, entry: PoolExercise, day: string, zone: string): boolean {
  return entry.exercise.items.some((item) => {
    const card = progress.cards[recogniseCard(item)]
    return card !== undefined && isDueOn(card, day, zone)
  })
}

function allowed(input: PlanInput, entry: PoolExercise, recent: ReadonlySet<string>): boolean {
  const activity = activityOf(entry.exercise)
  if (!input.activities.includes(activity)) return false
  if (activity === 'reading' && levelIndex(entry.level) < READING_FROM) return false
  return activity !== 'idioms' || !recent.has(entry.exercise.id) || isDueItem(input.progress, entry, input.day, input.zone)
}

/**
 * The review of a local day: the due cards (most overdue first, at most ten), then the learner's mistakes, then
 * what is left to keep fresh, about 14 / 28 / 42 entries for 5 / 10 / 15 minutes. It is never padded with repeats:
 * with little to review it is shorter, and `total` is the real number.
 *
 * The same progress, pair, day and settings give the same plan on any phone. What was done today (the markers
 * in `daily[day]`, written by whichever phone did it) stays in the plan, counted, though a card's due date has moved
 * since: the due cards are the done ones plus the most overdue of the rest up to the limit, the mistakes are read
 * from the days BEFORE today, and the order of the rest is a fixed sort on the day, so answering neither
 * reshuffles nor shrinks the plan.
 */
export function buildPlan(input: PlanInput): Plan {
  const { progress, day } = input
  const today = markersOf(progress.daily[day])
  const target = PLAN_SIZE[input.minutes]
  const cardsOn = input.activities.includes('cards')
  const doneCards = cardsOn ? today.filter((m) => m.kind === 'card' && input.cardIds.has(m.id)).map((m) => m.id) : []
  const dueIds = cardsOn ? [...doneCards.toSorted(), ...dueCardIds(input, new Set(doneCards)).slice(0, Math.max(0, DUE_LIMIT - doneCards.length))] : []
  const doneCount = new Set(doneCards).size

  const recent = recentIdioms(progress, day)
  const usable = input.pool.filter((entry) => allowed(input, entry, recent))
  const standings = standingsOf(progress, usable, day)
  const seed = `${progress.pair}|${day}`
  const doneExercises = new Set(today.filter((m) => m.kind !== 'card').map((m) => m.id))
  const seen = usable.filter((e) => standings.get(e.exercise.id)?.seen === true)
  const mistakes = seen.filter((e) => standings.get(e.exercise.id)?.mistake === true).map((e) => e.exercise.id)
  const mistakeSet = new Set(mistakes)
  const others = seen.map((e) => e.exercise.id).filter((id) => !mistakeSet.has(id))

  const mistakeCap = Math.ceil(Math.max(0, target - dueIds.length) / 2)
  const mistakeDone = mistakes.filter((id) => doneExercises.has(id)).toSorted()
  const mistakeNext = mistakes.filter((id) => !doneExercises.has(id)).toSorted(byRank(seed)).slice(0, Math.max(0, mistakeCap - mistakeDone.length))
  const restCap = Math.max(0, target - dueIds.length - mistakeDone.length - mistakeNext.length)
  const restDone = others.filter((id) => doneExercises.has(id)).toSorted()
  const restNext = others.filter((id) => !doneExercises.has(id)).toSorted(byRank(seed)).slice(0, Math.max(0, restCap - restDone.length))

  const groups: readonly PlanGroup[] = [
    { id: 'due', entries: entriesOf('card', dueIds.slice(0, doneCount), dueIds.slice(doneCount)) },
    { id: 'mistakes', entries: entriesOf('exercise', mistakeDone, mistakeNext) },
    { id: 'rest', entries: entriesOf('exercise', restDone, restNext) },
  ]
  const entries = groups.flatMap((g) => g.entries)
  return { groups, total: entries.length, done: entries.filter((e) => e.done).length }
}

/** How one day's markers say each exercise ended. */
export function outcomesToday(progress: Progress, day: string): ReadonlyMap<string, Marker> {
  return new Map(markersOf(progress.daily[day]).map((m) => [m.id, m]))
}
