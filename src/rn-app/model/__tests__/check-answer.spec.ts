import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { checkAnswer } from '../check-answer.js'
import * as make from './make.js'

const text = (value: string) => ({ kind: 'text' as const, value })

describe('the player grades under the exercise rules', () => {
  it('Masse is another word than Maße when the exercise says so', () => {
    const exercise = { ...make.fill('f1', 'Das ist das ___ (Maß).', ['Maße']), distinct: ['Masse'] }
    expect(checkAnswer(exercise, text('Masse'), 'de').grade).toBe('wrong')
    expect(checkAnswer(exercise, text('Maße'), 'de').grade).toBe('right')
  })

  it('without that data ss for ß stays right with a note', () => {
    expect(checkAnswer(make.fill('f2', 'Der ___.', ['Fuß']), text('Fuss'), 'de').grade).toBe('right-note')
  })

  it('e for è is wrong where the accent is the point, and a note elsewhere', () => {
    const point = { ...make.fill('f3', '___ un libro.', ['È']), strictAccents: true }
    expect(checkAnswer(point, text('e'), 'it').grade).toBe('wrong')
    expect(checkAnswer(point, text('è'), 'it').grade).toBe('right')
    expect(checkAnswer(make.fill('f4', 'Va bene così.', ['così']), text('cosi'), 'it').grade).toBe('right-note')
  })

  it('a typo that lands on another valid form is wrong, never almost', () => {
    const exercise = { ...make.translate('t1', 'We eat', ['mangiamo']), others: ['mangiano'] }
    expect(checkAnswer(exercise, text('mangiano'), 'it').grade).toBe('wrong')
  })

  it('the ExercisePlayer screen grades through checkAnswer, not around it', () => {
    const source = readFileSync(new URL('../../player/ExerciseStage.tsx', import.meta.url), 'utf8')
    expect(source).toContain('checkAnswer(exercise, answer, language)')
    expect(source).not.toContain('gradeExercise(')
  })
})
