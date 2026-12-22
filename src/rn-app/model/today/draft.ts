import type { ActivityId, ReviewMinutes } from '../../../shared/progress.js'

/** The two settings of the daily review that are edited together and saved by one Save. */
export interface ReviewDraft {
  readonly minutes: ReviewMinutes
  readonly activities: readonly ActivityId[]
}

const sameSet = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((id) => b.includes(id))

/** True when the draft differs from what is saved: the Save / Discard bar shows only then. */
export function isDirty(draft: ReviewDraft | null, saved: ReviewDraft): boolean {
  return draft !== null && (draft.minutes !== saved.minutes || !sameSet(draft.activities, saved.activities))
}
