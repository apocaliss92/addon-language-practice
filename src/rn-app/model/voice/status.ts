import type { SpeechInputAvailability, SpeechOutputAvailability } from '@dominevo/viewer-kit'
import type { DeviceCapabilities } from '../../capabilities.js'

/**
 * What the phone's voice can do for the learned language. `unknown` is the state before the phone has answered:
 * it is not an answer, so nothing reads it as "absent" (a screen waits, a list says "checking").
 */
export type SpeakState = 'unknown' | 'ready' | 'no-voice' | 'unsupported'
/** What its speech recognition can do. `denied` is a permission the learner refused; one never asked is `ready`. `not-ready` is a phone that knows the language and has dictation or its speech files to turn on (`not-ready.ts`). */
export type ListenState = 'unknown' | 'ready' | 'not-ready' | 'no-language' | 'unsupported' | 'denied'

export interface VoiceStatus {
  readonly speak: SpeakState
  readonly listen: ListenState
}

export const UNKNOWN_VOICE: VoiceStatus = { speak: 'unknown', listen: 'unknown' }

export function speakStateOf(availability: SpeechOutputAvailability): SpeakState {
  switch (availability) {
    case 'available':
      return 'ready'
    case 'language-missing':
      return 'no-voice'
    case 'not-supported':
      return 'unsupported'
  }
}

/** The microphone permission is asked only when the learner taps the microphone, so "needed" does not block anything. */
export function listenStateOf(availability: SpeechInputAvailability): ListenState {
  switch (availability) {
    case 'available':
    case 'permission-needed':
      return 'ready'
    case 'language-missing':
      return 'no-language'
    case 'not-supported':
      return 'unsupported'
    case 'permission-denied':
      return 'denied'
  }
}

export const isSettled = (status: VoiceStatus): boolean => status.speak !== 'unknown' && status.listen !== 'unknown'

/**
 * Whether a screen may be drawn. With no course there is no language to ask the phone about, so nothing waits for an answer
 * that would never come (the course could not be read, or no language is chosen yet): waiting there was an endless "Loading".
 */
export const isVoiceSettled = (tag: string | null, status: VoiceStatus): boolean => tag === null || isSettled(status)

/**
 * The yes/no the exercise models read: a state that can do the work lets an exercise through, and so does one the learner can
 * fix on the phone, because the exercise itself then says how. A lesson keeps the value it opened with, so a phone made
 * ready half-way finds its speaking exercises there.
 */
export function capabilitiesOf(status: VoiceStatus): DeviceCapabilities {
  return { speak: status.speak === 'ready', recognise: status.listen === 'ready' || status.listen === 'not-ready' }
}
