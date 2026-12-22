import type { Exercise } from '../../shared/content-schema.js'
import { expectedAnswer, type GenderLabel, type Graded } from './grade.js'

export interface RightNote {
  /** The text key of the remark (`player.note.<note>`). */
  readonly key: string
  readonly answer: string
}

/** What the panel under an answered exercise says; the screen only draws it. */
export interface Feedback {
  /** `good` is right (or not scored); `bad` is wrong or almost. Always paired with an icon and a word. */
  readonly tone: 'good' | 'bad'
  readonly title: 'player.right' | 'player.wrong' | 'player.almost' | 'player.ungraded'
  /** A right answer written another way: how it is usually written. */
  readonly note: RightNote | null
  /** The right form, shown when the answer was not right. */
  readonly answer: string | null
  readonly explanation: string
  /** The exercise is asked again before the lesson ends. */
  readonly again: boolean
}

export function feedbackOf(graded: Graded, exercise: Exercise, again: boolean, genderLabel: GenderLabel): Feedback {
  const answer = expectedAnswer(exercise, genderLabel)
  const base = { explanation: exercise.explanation, again, note: null, answer: null }
  switch (graded.grade) {
    case 'right':
      return { ...base, tone: 'good', title: 'player.right' }
    case 'right-note':
      return { ...base, tone: 'good', title: 'player.right', note: { key: `player.note.${graded.note ?? 'accent'}`, answer } }
    case 'ungraded':
      return { ...base, tone: 'good', title: 'player.ungraded' }
    case 'almost':
      return { ...base, tone: 'bad', title: 'player.almost', answer }
    case 'wrong':
      return { ...base, tone: 'bad', title: 'player.wrong', answer }
  }
}
