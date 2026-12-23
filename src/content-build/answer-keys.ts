/** The answer key of a unit as one line each, "spoken or prompt => right option", so a person can READ it. */
import type { Exercise } from '../shared/content/exercise.js'
import { lessonsOf, type PairModel } from './model.js'

export interface AnswerKey {
  readonly lesson: string
  readonly exercise: string
  readonly type: 'choice' | 'listening' | 'idiom-meaning' | 'reading'
  readonly asked: string
  readonly position: number
  readonly right: string
}

function keysOf(lesson: string, e: Exercise): readonly AnswerKey[] {
  const key = (type: AnswerKey['type'], asked: string, options: readonly string[], answer: number, id = e.id): AnswerKey => ({ lesson, exercise: id, type, asked, position: answer + 1, right: options[answer] ?? '(no such option)' })
  switch (e.type) {
    case 'choice': return [key('choice', e.prompt, e.options, e.answer)]
    case 'listening': return [key('listening', e.spoken, e.options, e.answer)]
    case 'idiom-meaning': return [key('idiom-meaning', e.idiom, e.options, e.answer)]
    case 'reading': return e.questions.map((q, i) => key('reading', q.prompt, q.options, q.answer, `${e.id}#${i + 1}`))
    default: return []
  }
}

export function answerKeysOf(model: PairModel, unitId: string): readonly AnswerKey[] {
  return lessonsOf(model).filter((l) => l.unit.id === unitId).flatMap((l) => l.lesson.exercises.flatMap((e) => keysOf(l.lesson.id, e)))
}

export const describeKey = (k: AnswerKey): string => `${k.exercise}  [${k.type}, #${k.position}]  ${k.asked}  =>  ${k.right}`
