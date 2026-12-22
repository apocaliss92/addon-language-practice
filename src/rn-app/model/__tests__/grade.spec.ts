import { describe, expect, it } from 'vitest'
import * as make from './make.js'
import { expectedAnswer, gradeExercise, isRight } from '../grade.js'

const choice = make.choice('c1', 'Which one is "cat"?', ['cane', 'gatto', 'topo'], 1)
const fill = make.fill('f1', 'Io ___ uno studente.', ['sono'])
const translate = make.translate('t1', 'Good morning', ['Buongiorno', 'Buon giorno'])
const reorder = make.reorder('r1', 'I am happy', ['felice', 'sono', 'Io'], ['Io', 'sono', 'felice'])
const listening = make.listening('l1', 'Come stai?', ['How are you?', 'Where are you?'], 0)
const dictation = make.dictation('d1', 'Come stai?', ['Come stai?'])
const pronunciation = make.pronunciation('p1', 'Piacere', 'Nice to meet you')

const rules = { language: 'it' } as const

describe('gradeExercise', () => {
  it('grades a choice by index and an unanswered choice as wrong', () => {
    expect(gradeExercise(choice, { kind: 'index', value: 1 }, rules).grade).toBe('right')
    expect(gradeExercise(choice, { kind: 'index', value: 0 }, rules).grade).toBe('wrong')
    expect(gradeExercise(choice, { kind: 'index', value: null }, rules).grade).toBe('wrong')
  })

  it('grades typed answers leniently (case, punctuation) against any accepted answer', () => {
    expect(gradeExercise(fill, { kind: 'text', value: ' SONO ' }, rules).grade).toBe('right')
    expect(gradeExercise(translate, { kind: 'text', value: 'buon giorno!' }, rules).grade).toBe('right')
    expect(gradeExercise(translate, { kind: 'text', value: 'buonasera' }, rules).grade).toBe('wrong')
    expect(gradeExercise(dictation, { kind: 'text', value: 'come stai' }, rules).grade).toBe('right')
    expect(gradeExercise(listening, { kind: 'index', value: 0 }, rules).grade).toBe('right')
    expect(gradeExercise(listening, { kind: 'index', value: 1 }, rules).grade).toBe('wrong')
  })

  it('carries the note of an accepted spelling and the almost of a typo', () => {
    const cosi = make.fill('f2', 'Va ___ bene.', ['così'])
    expect(gradeExercise(cosi, { kind: 'text', value: 'cosi' }, rules)).toEqual({ grade: 'right-note', note: 'accent' })
    const long = make.translate('t2', 'Library', ['biblioteca'])
    expect(gradeExercise(long, { kind: 'text', value: 'bibloteca' }, rules).grade).toBe('almost')
  })

  it('grades a reorder by the built order', () => {
    expect(gradeExercise(reorder, { kind: 'words', value: ['Io', 'sono', 'felice'] }, rules).grade).toBe('right')
    expect(gradeExercise(reorder, { kind: 'words', value: ['sono', 'Io', 'felice'] }, rules).grade).toBe('wrong')
  })

  it('never scores a pronunciation: said aloud is ungraded, not right', () => {
    expect(gradeExercise(pronunciation, { kind: 'done' }, rules).grade).toBe('ungraded')
    expect(isRight('ungraded')).toBe(false)
    expect(gradeExercise(choice, { kind: 'text', value: 'gatto' }, rules).grade).toBe('wrong')
    expect(gradeExercise(fill, { kind: 'index', value: 0 }, rules).grade).toBe('wrong')
  })
})

describe('expectedAnswer', () => {
  it('names the answer to show after a wrong one, per type', () => {
    expect(expectedAnswer(choice)).toBe('gatto')
    expect(expectedAnswer(fill)).toBe('Io sono uno studente.')
    expect(expectedAnswer(translate)).toBe('Buongiorno')
    expect(expectedAnswer(reorder)).toBe('Io sono felice')
    expect(expectedAnswer(listening)).toBe('How are you?')
    expect(expectedAnswer(dictation)).toBe('Come stai?')
    expect(expectedAnswer(pronunciation)).toBe('Piacere')
  })
})
