import type { Exercise } from '../../shared/content-schema.js'
import type { Mistakes } from '../../shared/mistakes.js'
import { reviewLine } from './review-line.js'
import { speechTextOf } from './voice/speech-text.js'

const BLANK = '___'

/** One thing to remember at the end of a lesson: the right form, what the learner had chosen, and what the phone can read. */
export interface ResultEntry {
  readonly id: string
  /** The wrong answer the learner gave, as the mistakes list keeps it; null when nothing was kept (pairs, order). */
  readonly chosen: string | null
  /** The right form in the course's language, for the phone to read; null when the exercise has none worth reading. */
  readonly speech: string | null
}

/** The text of the course's language that goes with a right answer, or null when the exercise has no such text. */
export function spokenFormOf(exercise: Exercise): string | null {
  const own = speechTextOf(exercise)
  if (own !== null) return own
  switch (exercise.type) {
    case 'choice': {
      const option = exercise.options[exercise.answer] ?? ''
      return exercise.prompt.includes(BLANK) && option !== '' ? exercise.prompt.replace(BLANK, option) : null
    }
    case 'gender':
      return exercise.noun
    case 'idiom-meaning':
      return exercise.idiom
    case 'fill':
    case 'reorder':
      return reviewLine(exercise, () => '')
    default:
      return null
  }
}

/** The entries of the "to remember" list, in the order of the review. */
export function resultEntries(review: readonly Exercise[], mistakes: Mistakes): readonly ResultEntry[] {
  return review.map((exercise) => {
    const wrong = mistakes[exercise.id]?.wrong ?? ''
    return { id: exercise.id, chosen: wrong === '' ? null : wrong, speech: spokenFormOf(exercise) }
  })
}
