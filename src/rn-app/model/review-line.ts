import type { Exercise } from '../../shared/content-schema.js'
import { expectedAnswer, type GenderLabel } from './grade.js'

const BLANK = '___'

/**
 * What to remember about a mistake: the right form inside its sentence or prompt, not the bare form. A choice with a blank
 * gets its option in the blank; a gender is the noun with its gender written out.
 */
export function reviewLine(exercise: Exercise, genderLabel: GenderLabel): string {
  switch (exercise.type) {
    case 'choice': {
      const option = exercise.options[exercise.answer] ?? ''
      return exercise.prompt.includes(BLANK) ? exercise.prompt.replace(BLANK, option) : `${exercise.prompt} ${option}`
    }
    case 'gender':
      return `${exercise.noun}: ${expectedAnswer(exercise, genderLabel)}`
    case 'idiom-meaning':
      return `${exercise.idiom}: ${exercise.options[exercise.answer] ?? ''}`
    case 'listening':
      return `${exercise.spoken}: ${exercise.options[exercise.answer] ?? ''}`
    default:
      return expectedAnswer(exercise, genderLabel)
  }
}
