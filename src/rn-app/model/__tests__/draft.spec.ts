import { describe, expect, it } from 'vitest'
import * as make from './make.js'
import { answerOf, emptyDraft } from '../draft.js'
import { tapLeft, tapRight } from '../match.js'
import { gradeExercise } from '../grade.js'

const rules = { language: 'de' } as const
const pairs = make.match('m', [['der Zug', 'il treno'], ['das Gleis', 'il binario'], ['die Verspätung', 'il ritardo']])
const passage = make.reading('rd', 'Anna fährt nach Köln.', [
  { prompt: 'Wohin fährt Anna?', options: ['Köln', 'Bonn'], answer: 0 },
  { prompt: 'Womit?', options: ['Bus', 'Zug', 'Auto'], answer: 1 },
])

describe('the draft of a pronunciation', () => {
  const say = make.pronunciation('p', 'Guten Tag', 'Good day')
  it('has no answer until the phone has listened', () => {
    expect(answerOf(say, emptyDraft(say))).toBeNull()
  })
  it('is answered by what the phone understood, never by the learner saying so', () => {
    expect(answerOf(say, { ...emptyDraft(say), spoken: { complete: true } })).toEqual({ kind: 'spoken', complete: true })
    expect(answerOf(say, { ...emptyDraft(say), spoken: { complete: false } })).toEqual({ kind: 'spoken', complete: false })
  })
})

describe('the draft of an exercise', () => {
  it('has no answer until something is entered', () => {
    for (const e of [make.choice('c', 'x', ['a', 'b'], 0), make.fill('f', 'a ___', ['b']), make.reorder('r', 'x', ['b', 'a'], ['a', 'b']), make.gender('g', 'Zug', 'masculine'), pairs, passage]) {
      expect(answerOf(e, emptyDraft(e))).toBeNull()
    }
  })

  it('a match is answered once every pair is made, and graded by the pair at the same index', () => {
    let match = emptyDraft(pairs).match
    match = tapRight(tapLeft(match, 0), 0)
    match = tapRight(tapLeft(match, 1), 1)
    expect(answerOf(pairs, { ...emptyDraft(pairs), match })).toBeNull()
    const right = tapRight(tapLeft(match, 2), 2)
    const answer = answerOf(pairs, { ...emptyDraft(pairs), match: right })
    expect(answer && gradeExercise(pairs, answer, rules).grade).toBe('right')
    let swapped = tapRight(tapLeft(emptyDraft(pairs).match, 0), 1)
    swapped = tapRight(tapLeft(swapped, 1), 0)
    swapped = tapRight(tapLeft(swapped, 2), 2)
    const wrong = answerOf(pairs, { ...emptyDraft(pairs), match: swapped })
    expect(wrong && gradeExercise(pairs, wrong, rules).grade).toBe('wrong')
  })

  it('a reading is answered once every question has an option, and is right only when all are', () => {
    const half = { ...emptyDraft(passage), picks: [0, null] }
    expect(answerOf(passage, half)).toBeNull()
    const good = answerOf(passage, { ...emptyDraft(passage), picks: [0, 1] })
    expect(good && gradeExercise(passage, good, rules).grade).toBe('right')
    const bad = answerOf(passage, { ...emptyDraft(passage), picks: [0, 2] })
    expect(bad && gradeExercise(passage, bad, rules).grade).toBe('wrong')
  })

  it('keeps the typed text of a fill as entered', () => {
    const f = make.fill('f', 'a ___', ['b'])
    expect(answerOf(f, { ...emptyDraft(f), text: '  ' })).toBeNull()
    expect(answerOf(f, { ...emptyDraft(f), text: 'b' })).toEqual({ kind: 'text', value: 'b' })
  })
})
