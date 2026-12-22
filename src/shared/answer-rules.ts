/**
 * The text-judging rules of one exercise: the exercise's own data (`strictAccents`, `distinct`, `others`)
 * on top of the language it is written in. The language profile decides whether an accent can be the
 * point at all (German transliterates, so `strictAccents` never applies there). One function, shared by the
 * content validator and the app, so what is validated is what is graded.
 */
import type { TextRules } from './answer-check.js'
import type { Language } from './content/common.js'
import type { Exercise } from './content/exercise.js'

export function rulesOf(exercise: Exercise, language: Language): TextRules {
  return {
    language,
    ...(exercise.strictAccents === undefined ? {} : { strictAccents: exercise.strictAccents }),
    ...(exercise.distinct === undefined ? {} : { distinct: exercise.distinct }),
    ...(exercise.others === undefined ? {} : { others: exercise.others }),
  }
}
