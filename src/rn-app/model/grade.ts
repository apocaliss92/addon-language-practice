import { checkChoice, checkReorder, judgeText, type TextNote, type TextRules } from '../../shared/answer-check.js'
import type { Exercise } from '../../shared/content-schema.js'

/** What the learner gave for one exercise; the kind says which exercise types it can answer. */
export type Answer =
  | { readonly kind: 'index'; readonly value: number | null }
  | { readonly kind: 'text'; readonly value: string }
  | { readonly kind: 'words'; readonly value: readonly string[] }
  /** Pronunciation without speech recognition: the learner says it aloud and confirms. */
  | { readonly kind: 'done' }

/**
 * How an answer was judged. `ungraded` is a pronunciation the learner confirmed: nothing heard it, so
 * it is never right and never wrong, and it stays out of the score.
 */
export type Grade = 'right' | 'right-note' | 'almost' | 'wrong' | 'ungraded'

export interface Graded {
  readonly grade: Grade
  /** What the learner wrote differently from the listed answer, for `right-note`. */
  readonly note: TextNote | null
}

const graded = (grade: Grade, note: TextNote | null = null): Graded => ({ grade, note })

/** Typed answers are judged per language: `rules.language` is the language the learner writes. */
export function gradeExercise(exercise: Exercise, answer: Answer, rules: TextRules): Graded {
  switch (exercise.type) {
    case 'choice':
      return graded(answer.kind === 'index' && checkChoice(answer.value, exercise.answer) ? 'right' : 'wrong')
    case 'fill':
    case 'translate':
    case 'listening': {
      if (answer.kind !== 'text') return graded('wrong')
      const judged = judgeText(answer.value, exercise.answers, rules)
      return graded(judged.verdict, judged.note)
    }
    case 'reorder':
      return graded(answer.kind === 'words' && checkReorder(answer.value, exercise.answer) ? 'right' : 'wrong')
    case 'pronunciation':
      return graded(answer.kind === 'done' ? 'ungraded' : 'wrong')
  }
}

/** Right, or right with a remark about the spelling. */
export function isRight(grade: Grade): boolean {
  return grade === 'right' || grade === 'right-note'
}

/** The answer to show after a wrong one. */
export function expectedAnswer(exercise: Exercise): string {
  switch (exercise.type) {
    case 'choice':
      return exercise.options[exercise.answer] ?? ''
    case 'fill':
    case 'translate':
    case 'listening':
      return exercise.answers[0] ?? ''
    case 'reorder':
      return exercise.answer.join(' ')
    case 'pronunciation':
      return exercise.phrase
  }
}
