import type { Exercise, Language } from '../../shared/content-schema.js'
import { rulesOf } from '../../shared/answer-rules.js'
import { gradeExercise, shownAnswer, type Answer, type Graded } from './grade.js'
import { recordResult, type Session, type Step } from './session.js'

/** What the player does when the learner presses Check: grade the answer under the exercise's own rules. */
export function checkAnswer(exercise: Exercise, answer: Answer, language: Language): Graded {
  return gradeExercise(exercise, answer, rulesOf(exercise, language))
}

/** Check pressed: the answer graded under the exercise's rules, and the session as it is after that grade. */
export function checkStep(exercise: Exercise, session: Session, answer: Answer, language: Language): { readonly graded: Graded; readonly step: Step } {
  const graded = checkAnswer(exercise, answer, language)
  return { graded, step: recordResult(session, graded.grade, shownAnswer(exercise, answer)) }
}
