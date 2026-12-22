import { describe, expect, it } from 'vitest'
import * as make from './make.js'
import { feedbackOf } from '../feedback.js'

const label = (g: string): string => `<${g}>`

const fill = make.fill('f', 'Ich fahre mit ___ Zug.', ['dem'])

describe('the feedback after an answer', () => {
  it('says right, with the explanation and no answer to show', () => {
    expect(feedbackOf({ grade: 'right', note: null }, fill, false, label)).toEqual({ tone: 'good', title: 'player.right', note: null, answer: null, explanation: 'Because.', again: false })
  })

  it('names the usual spelling of a right answer written another way', () => {
    const f = feedbackOf({ grade: 'right-note', note: 'umlaut' }, fill, false, label)
    expect(f.tone).toBe('good')
    expect(f.note).toEqual({ key: 'player.note.umlaut', answer: 'Ich fahre mit dem Zug.' })
  })

  it('says wrong with the right form, the explanation, and that the exercise comes back', () => {
    const f = feedbackOf({ grade: 'wrong', note: null }, fill, true, label)
    expect(f).toMatchObject({ tone: 'bad', title: 'player.wrong', answer: 'Ich fahre mit dem Zug.', again: true })
  })

  it('an almost is not right: it shows the form too, in the bad tone', () => {
    expect(feedbackOf({ grade: 'almost', note: null }, fill, true, label)).toMatchObject({ tone: 'bad', title: 'player.almost', answer: 'Ich fahre mit dem Zug.' })
  })

  it('an ungraded answer is neither good news nor bad', () => {
    expect(feedbackOf({ grade: 'ungraded', note: null }, make.pronunciation('p', 'Ciao', 'Hello'), false, label)).toMatchObject({ tone: 'good', title: 'player.ungraded', answer: null })
  })

  it('shows the gender written out as the right form of a gender exercise, for two language profiles', () => {
    expect(feedbackOf({ grade: 'wrong', note: null }, make.gender('g', 'Verspätung', 'feminine'), true, label).answer).toBe('<feminine>')
    expect(feedbackOf({ grade: 'wrong', note: null }, make.gender('g', 'kat', 'common'), true, label).answer).toBe('<common>')
  })
})
