import { checkChoice, checkReorder, checkText } from '../../shared/answer-check.js'
import type { Exercise } from '../../shared/content-schema.js'

/** What the learner gave for one exercise; the kind says which exercise types it can answer. */
export type Answer =
  | { readonly kind: 'index'; readonly value: number | null }
  | { readonly kind: 'text'; readonly value: string }
  | { readonly kind: 'words'; readonly value: readonly string[] }
  /** Pronunciation without speech recognition: the learner says it aloud and confirms. */
  | { readonly kind: 'done' }

export function gradeExercise(exercise: Exercise, answer: Answer): boolean {
  switch (exercise.type) {
    case 'choice':
      return answer.kind === 'index' && checkChoice(answer.value, exercise.answer)
    case 'fill':
    case 'translate':
    case 'listening':
      return answer.kind === 'text' && checkText(answer.value, exercise.answers)
    case 'reorder':
      return answer.kind === 'words' && checkReorder(answer.value, exercise.answer)
    case 'pronunciation':
      return answer.kind === 'done'
  }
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

/** The share of exercises answered right; no exercises is 0, never NaN. */
export function lessonScore(results: readonly boolean[]): number {
  if (results.length === 0) return 0
  return results.filter(Boolean).length / results.length
}
