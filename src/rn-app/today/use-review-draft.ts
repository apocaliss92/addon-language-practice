import { useState } from 'react'
import { setActivities, setReviewMinutes, type ActivityId, type ReviewMinutes } from '../../shared/progress.js'
import { isDirty, type ReviewDraft } from '../model/today/draft.js'
import { activitiesOf, toggled } from '../model/today/activities.js'
import { usePractice } from '../practice.js'

export interface ReviewDraftState {
  readonly current: ReviewDraft
  readonly dirty: boolean
  /** The activities there are for the pair being learned. */
  readonly offered: readonly ActivityId[]
  readonly setMinutes: (minutes: ReviewMinutes) => void
  /** False when the change would leave no activity on: nothing changes. */
  readonly toggle: (id: ActivityId) => boolean
  readonly save: () => void
  readonly discard: () => void
}

/** A local draft of the review's usual length and activities: nothing is written until Save, and Discard goes back to what is saved. */
export function useReviewDraft(): ReviewDraftState | null {
  const { pair, progress, update } = usePractice()
  const [draft, setDraft] = useState<ReviewDraft | null>(null)
  if (progress === null) return null
  const saved: ReviewDraft = { minutes: progress.reviewMinutes, activities: progress.activities }
  const current = draft ?? saved
  const offered = activitiesOf(pair)
  return {
    current,
    offered,
    dirty: isDirty(draft, saved),
    setMinutes: (minutes) => setDraft({ ...current, minutes }),
    toggle: (id) => {
      const next = toggled(current.activities, id, offered)
      if (next === null) return false
      setDraft({ ...current, activities: next })
      return true
    },
    save: () => {
      if (draft === null) return
      update((p, now) => setActivities(setReviewMinutes(p, draft.minutes, now), draft.activities, now))
      setDraft(null)
    },
    discard: () => setDraft(null),
  }
}
