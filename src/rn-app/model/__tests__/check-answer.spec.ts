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
})

describe('the check step the player runs', () => {
  it('grades through the exercise rules and records that grade in the session', async () => {
    const { checkStep } = await import('../check-answer.js')
    const { startSession } = await import('../session.js')
    const exercise = { ...make.fill('f9', 'Das ist das ___ (Maß).', ['Maße']), distinct: ['Masse'] }
    const session = startSession([exercise])
    const wrong = checkStep(exercise, session, text('Masse'), 'de')
    expect(wrong.graded.grade).toBe('wrong')
    expect(wrong.step.settled.length + wrong.step.waiting.length).toBe(1)
    const right = checkStep(exercise, session, text('Maße'), 'de')
    expect(right.graded.grade).toBe('right')
    expect(right.step.settled.map((s) => s.outcome)).toEqual(['right'])
  })
})
