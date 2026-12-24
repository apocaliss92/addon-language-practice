import type { ActivityId, Exercise } from '../../../shared/content-schema.js'
import { ACTIVITIES } from '../../../shared/content-schema.js'
import { splitPair } from '../../../shared/content/common.js'
import { makesSentences } from '../../../shared/sentences/sentence-cards.js'
import type { VoiceStatus } from '../voice/status.js'

/** The activity an exercise belongs to in the daily review. Cards are not exercises: they are the cards activity. */
export function activityOf(exercise: Exercise): ActivityId {
  if (exercise.activity === 'sentences') return 'sentences'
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

/**
 * Why an activity cannot run on this phone: the phone has not answered yet (`checking`, which is not "not available"),
 * the voice of the language is missing, the phone has no speech at all, it does not recognise the language, or the
 * learner refused the microphone.
 */
export type UnavailableReason = 'checking' | 'voice-missing' | 'voice-unsupported' | 'not-recognised' | 'permission-denied'

export interface ActivityState {
  readonly id: ActivityId
  readonly reason: UnavailableReason | null
}

function listeningReason(status: VoiceStatus): UnavailableReason | null {
  switch (status.speak) {
    case 'unknown':
      return 'checking'
    case 'no-voice':
      return 'voice-missing'
    case 'unsupported':
      return 'voice-unsupported'
    case 'ready':
      return null
  }
}

function speakingReason(status: VoiceStatus): UnavailableReason | null {
  switch (status.listen) {
    case 'unknown':
      return 'checking'
    case 'no-language':
    case 'unsupported':
      return 'not-recognised'
    case 'denied':
      return 'permission-denied'
    // Fixable on the phone: the exercise is asked and says how, instead of going missing.
    case 'not-ready':
    case 'ready':
      return null
  }
}

/** Every activity, with the true reason when this phone cannot do it. */
export function activityStates(status: VoiceStatus): readonly ActivityState[] {
  return ACTIVITIES.map((id) => ({ id, reason: id === 'listening' ? listeningReason(status) : id === 'speaking' ? speakingReason(status) : null }))
}

/** The activities a pair has: sentences to complete are made only for some learned languages, and elsewhere they are not shown at all. */
export function activitiesOf(pair: string | null): readonly ActivityId[] {
  const learned = pair === null ? null : (splitPair(pair)?.to ?? null)
  return ACTIVITIES.filter((id) => id !== 'sentences' || makesSentences(learned))
}

/** The activities that are on AND can run here: what the plan of the day is built from. */
export function usableActivities(on: readonly ActivityId[], status: VoiceStatus): readonly ActivityId[] {
  const blocked = new Set(activityStates(status).filter((s) => s.reason !== null).map((s) => s.id))
  return on.filter((id) => !blocked.has(id))
}

/** Turning one activity on or off: refuses (null) the change that would leave none of the `offered` ones on. */
export function toggled(on: readonly ActivityId[], id: ActivityId, offered: readonly ActivityId[] = ACTIVITIES): readonly ActivityId[] | null {
  const next = on.includes(id) ? on.filter((x) => x !== id) : ACTIVITIES.filter((x) => x === id || on.includes(x))
  return next.some((x) => offered.includes(x)) ? next : null
}
