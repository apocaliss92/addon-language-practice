import type { Exercise } from '../../shared/content-schema.js'
import type { Mistakes } from '../../shared/mistakes.js'
import { reviewLine } from './review-line.js'
import type { GenderLabel } from './grade.js'
import { choiceSpeechOf, genderSpeechOf, type ItemLookup } from './voice/listen-text.js'
import { speechTextOf } from './voice/speech-text.js'
import type { Language } from '../../shared/content-schema.js'

const BLANK = '___'

/** What tells a text of the learned language from one of the learner's: the language of the course (null with no course) and its items. */
export interface Learned {
  readonly language: Language | null
  readonly itemOf: ItemLookup
}

/** One thing to remember at the end of a lesson: the right form, what the learner had chosen, and what the phone can read. */
export interface ResultEntry {
  readonly id: string
  /** The right form, alone: what the learner is to remember. */
  readonly title: string
  /** The wrong answer the learner gave, as the mistakes list keeps it; null when nothing was kept (pairs, order). */
  readonly chosen: string | null
  /** The right form in the course's language, for the phone to read; null when the exercise has none worth reading. */
  readonly speech: string | null
}

/** The text of the course's language that goes with a right answer, or null when the exercise has no such text. */
export function spokenFormOf(exercise: Exercise, learned: Learned): string | null {
  const own = speechTextOf(exercise)
  if (own !== null) return own
  switch (exercise.type) {
    case 'choice':
      return learned.language === null ? null : choiceSpeechOf(exercise, learned.language, learned.itemOf)
    case 'gender':
      return learned.language === null ? exercise.noun : genderSpeechOf(exercise, learned.language)
    case 'idiom-meaning':
      return exercise.idiom
    case 'fill':
    case 'reorder':
      return reviewLine(exercise, () => '')
    case 'translate':
    case 'idiom-complete':
      return exercise.full
    default:
      return null
  }
}

/** The right form as the row's title: the option itself for a choice (not its question next to it), the sentence for a listening. */
export function titleOf(exercise: Exercise, genderLabel: GenderLabel): string {
  switch (exercise.type) {
    case 'choice':
      return exercise.prompt.includes(BLANK) ? reviewLine(exercise, genderLabel) : (exercise.options[exercise.answer] ?? '')
    case 'listening':
      return exercise.spoken
    default:
      return reviewLine(exercise, genderLabel)
  }
}

/** The entries of the "to remember" list, in the order of the review. */
export function resultEntries(review: readonly Exercise[], mistakes: Mistakes, genderLabel: GenderLabel, learned: Learned): readonly ResultEntry[] {
  return review.map((exercise) => {
    const wrong = mistakes[exercise.id]?.wrong ?? ''
    return { id: exercise.id, title: titleOf(exercise, genderLabel), chosen: wrong === '' ? null : wrong, speech: spokenFormOf(exercise, learned) }
  })
}
