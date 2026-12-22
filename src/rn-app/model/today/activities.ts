import type { ActivityId, Exercise } from '../../../shared/content-schema.js'
import { ACTIVITIES } from '../../../shared/content-schema.js'
import type { DeviceCapabilities } from '../../capabilities.js'

/** The activity an exercise belongs to in the daily review. Cards are not exercises: they are the cards activity. */
export function activityOf(exercise: Exercise): ActivityId {
  switch (exercise.type) {
    case 'listening':
    case 'dictation':
      return 'listening'
    case 'pronunciation':
      return 'speaking'
    case 'reading':
      return 'reading'
    case 'idiom-meaning':
    case 'idiom-complete':
      return 'idioms'
    default:
      return 'writing'
  }
}

/** Why an activity cannot run on this phone: it cannot read aloud, or it cannot listen. */
export type UnavailableReason = 'speak' | 'recognise'

export interface ActivityState {
  readonly id: ActivityId
  readonly reason: UnavailableReason | null
}

/** Every activity, with the true reason when this phone cannot do it. */
export function activityStates(caps: DeviceCapabilities): readonly ActivityState[] {
  return ACTIVITIES.map((id) => ({ id, reason: id === 'listening' && !caps.speak ? 'speak' : id === 'speaking' && !caps.recognise ? 'recognise' : null }))
}

/** The activities that are on AND can run here: what the plan of the day is built from. */
export function usableActivities(on: readonly ActivityId[], caps: DeviceCapabilities): readonly ActivityId[] {
  const blocked = new Set(activityStates(caps).filter((s) => s.reason !== null).map((s) => s.id))
  return on.filter((id) => !blocked.has(id))
}

/** Turning one activity on or off: refuses (null) the change that would leave none on. */
export function toggled(on: readonly ActivityId[], id: ActivityId): readonly ActivityId[] | null {
  const next = on.includes(id) ? on.filter((x) => x !== id) : ACTIVITIES.filter((x) => x === id || on.includes(x))
  return next.length === 0 ? null : next
}
