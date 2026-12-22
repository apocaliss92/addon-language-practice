import type { Exercise } from '../../shared/content-schema.js'
import type { DeviceCapabilities } from '../capabilities.js'

/**
 * Whether the player shows an exercise on this device. Listening and dictation need the phone to speak, a
 * pronunciation needs it to listen; while a capability is not released those exercises are not shown, and the
 * session settles them as skipped so a lesson never waits on them.
 */
export function isShown(exercise: Exercise, caps: DeviceCapabilities): boolean {
  switch (exercise.type) {
    case 'listening':
    case 'dictation':
      return caps.speak
    case 'pronunciation':
      return caps.recognise
    default:
      return true
  }
}
