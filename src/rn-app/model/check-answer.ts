import type { Exercise, Language } from '../../shared/content-schema.js'
import { rulesOf } from '../../shared/answer-rules.js'
import { gradeExercise, type Answer, type Graded } from './grade.js'

/** What the player does when the learner presses Check: grade the answer under the exercise's own rules. */
export function checkAnswer(exercise: Exercise, answer: Answer, language: Language): Graded {
  return gradeExercise(exercise, answer, rulesOf(exercise, language))
}
