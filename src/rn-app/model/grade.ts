import { checkChoice, checkReorder, judgeText, type TextNote, type TextRules } from '../../shared/answer-check.js'
import type { Exercise, Gender } from '../../shared/content-schema.js'

/** What the learner gave for one exercise; the kind says which exercise types it can answer. */
export type Answer =
  | { readonly kind: 'index'; readonly value: number | null }
  | { readonly kind: 'text'; readonly value: string }
  | { readonly kind: 'words'; readonly value: readonly string[] }
  | { readonly kind: 'gender'; readonly value: Gender | null }
  /** A match: for each left word, the index of the right word the learner paired to it. */
  | { readonly kind: 'pairs'; readonly value: readonly (number | null)[] }
  /** A reading: the option picked for each question. */
  | { readonly kind: 'answers'; readonly value: readonly (number | null)[] }
  /** A pronunciation the phone listened to: `complete` is whether it understood every word. */
  | { readonly kind: 'spoken'; readonly complete: boolean }

/**
 * How an answer was judged. `ungraded` is a pronunciation the phone did not fully understand and the learner
 * went on from: a phone that mishears is not a wrong answer, so it is never wrong, and it stays out of the score.
 */
export type Grade = 'right' | 'right-note' | 'almost' | 'wrong' | 'ungraded'

export interface Graded {
  readonly grade: Grade
  /** What the learner wrote differently from the listed answer, for `right-note`. */
  readonly note: TextNote | null
}

const graded = (grade: Grade, note: TextNote | null = null): Graded => ({ grade, note })

/** The options of an exercise answered by picking one, in the order the author wrote them. */
export function optionsOf(exercise: Exercise): readonly string[] | null {
  switch (exercise.type) {
    case 'choice':
    case 'listening':
    case 'idiom-meaning':
      return exercise.options
    default:
      return null
  }
}

/** The index of the right option of an exercise answered by picking one; null for any other. */
export function rightIndexOf(exercise: Exercise): number | null {
  switch (exercise.type) {
    case 'choice':
    case 'listening':
    case 'idiom-meaning':
      return exercise.answer
    default:
      return null
  }
}

/** Typed answers are judged per language: `rules.language` is the language the learner writes. */
export function gradeExercise(exercise: Exercise, answer: Answer, rules: TextRules): Graded {
  switch (exercise.type) {
    case 'choice':
    case 'listening':
    case 'idiom-meaning':
      return graded(answer.kind === 'index' && checkChoice(answer.value, exercise.answer) ? 'right' : 'wrong')
    case 'fill':
    case 'translate':
    case 'dictation':
    case 'idiom-complete': {
      if (answer.kind !== 'text') return graded('wrong')
      const judged = judgeText(answer.value, exercise.answers, rules)
      return graded(judged.verdict, judged.note)
    }
    case 'reorder':
      return graded(answer.kind === 'words' && (checkReorder(answer.value, exercise.answer) || (exercise.orders ?? []).some((order) => checkReorder(answer.value, order))) ? 'right' : 'wrong')
    case 'gender':
      return graded(answer.kind === 'gender' && (answer.value === exercise.answer || answer.value === exercise.alsoAnswer) ? 'right' : 'wrong')
    case 'pronunciation':
      return graded(answer.kind !== 'spoken' ? 'wrong' : answer.complete ? 'right' : 'ungraded')
    case 'match':
      return graded(answer.kind === 'pairs' && answer.value.length === exercise.pairs.length && answer.value.every((right, left) => right === left) ? 'right' : 'wrong')
    case 'reading':
      return graded(answer.kind === 'answers' && answer.value.length === exercise.questions.length && exercise.questions.every((question, i) => answer.value[i] === question.answer) ? 'right' : 'wrong')
  }
}

/**
 * The answer as the learner gave it, when it is text worth showing again beside the right one: the option picked,
 * the text typed, the words in their order. A match, a reading, a gender and a pronunciation have none (several
 * small choices or a label, not a line), and show only the right answer.
 */
export function shownAnswer(exercise: Exercise, answer: Answer): string | null {
  switch (exercise.type) {
    case 'choice':
    case 'listening':
    case 'idiom-meaning':
      return answer.kind === 'index' && answer.value !== null ? (exercise.options[answer.value] ?? null) : null
    case 'fill':
    case 'translate':
    case 'dictation':
    case 'idiom-complete':
      return answer.kind === 'text' && answer.value.trim() !== '' ? answer.value.trim() : null
    case 'reorder':
      return answer.kind === 'words' && answer.value.length > 0 ? answer.value.join(' ') : null
    default:
      return null
  }
}

/** Right, or right with a remark about the spelling. */
export function isRight(grade: Grade): boolean {
  return grade === 'right' || grade === 'right-note'
}

/** A gender written out in the learner's language (the app's `gender.*` text). */
export type GenderLabel = (gender: Gender) => string

/** The answer to show after a wrong one. A gender is shown by its label, never by the raw value. */
export function expectedAnswer(exercise: Exercise, genderLabel: GenderLabel): string {
  switch (exercise.type) {
    case 'choice':
    case 'listening':
    case 'idiom-meaning':
      return exercise.options[exercise.answer] ?? ''
    case 'fill':
    case 'idiom-complete':
      return exercise.full
    case 'translate':
      return exercise.full
    case 'dictation':
      return exercise.answers[0] ?? ''
    case 'reorder':
      return exercise.answer.join(' ')
    case 'gender':
      return exercise.alsoAnswer === undefined ? genderLabel(exercise.answer) : `${genderLabel(exercise.answer)} / ${genderLabel(exercise.alsoAnswer)}`
    case 'pronunciation':
      return exercise.phrase
    case 'match':
      return exercise.pairs.map((pair) => `${pair.left} - ${pair.right}`).join(', ')
    case 'reading':
      return exercise.questions.map((question) => question.options[question.answer] ?? '').join(', ')
  }
}
