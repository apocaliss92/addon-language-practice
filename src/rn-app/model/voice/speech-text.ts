import type { Exercise } from '../../../shared/content-schema.js'

/**
 * What the phone says (listening, dictation) or expects to hear (pronunciation) for an exercise: the text the author wrote
 * for the phone when it differs from the visible one, else the exercise's own sentence. Null for an exercise nobody speaks.
 */
export function speechTextOf(exercise: Exercise): string | null {
  switch (exercise.type) {
    case 'listening':
    case 'dictation':
      return exercise.speech ?? exercise.spoken
    case 'pronunciation':
      return exercise.speech ?? exercise.phrase
    default:
      return null
  }
}
