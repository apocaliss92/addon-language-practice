import type { Progress } from '../../../shared/progress.js'
import { reviewMinutesOn } from '../../../shared/progress.js'
import { isReviewMarker, markersOf } from './markers.js'
import type { GroupId, Plan } from './plan.js'

/** What one group of the plan shows: how many are done, and for the mistakes how many of the answered were right. */
export interface GroupStats {
  readonly id: GroupId
  readonly total: number
  readonly done: number
  /** Right over (right + wrong), among the exercises done today. Cards and skipped or ungraded entries are not graded. */
  readonly right: number
  readonly graded: number
}

export function groupStats(plan: Plan, progress: Progress, day: string): readonly GroupStats[] {
  const answers = new Map(markersOf(progress.daily[day]).filter(isReviewMarker).map((m) => [m.id, m.kind]))
  return plan.groups.map((group) => {
    const done = group.entries.filter((e) => e.done)
    const kinds = done.flatMap((e) => (e.kind === 'exercise' ? [answers.get(e.id)] : []))
    const right = kinds.filter((k) => k === 'right').length
    return { id: group.id, total: group.entries.length, done: done.length, right, graded: right + kinds.filter((k) => k === 'wrong').length }
  })
}

/** The summary of a finished day: every entry done, and the minutes over every phone. */
export interface DaySummary {
  readonly finished: boolean
  readonly total: number
  readonly minutes: number
}

export function daySummary(plan: Plan, progress: Progress, day: string): DaySummary {
  return { finished: plan.total > 0 && plan.done === plan.total, total: plan.total, minutes: reviewMinutesOn(progress, day) }
}
