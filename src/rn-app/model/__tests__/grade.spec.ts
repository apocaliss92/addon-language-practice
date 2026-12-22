import { describe, expect, it } from 'vitest'
import type { Exercise } from '../../../shared/content-schema.js'
import { expectedAnswer, gradeExercise, isRight } from '../grade.js'

const choice: Exercise = { id: 'c1', type: 'choice', prompt: 'Which one is "cat"?', options: ['cane', 'gatto', 'topo'], answer: 1 }
const fill: Exercise = { id: 'f1', type: 'fill', prompt: 'Io ___ uno studente.', answers: ['sono'] }
const translate: Exercise = { id: 't1', type: 'translate', prompt: 'Good morning', answers: ['Buongiorno', 'Buon giorno'] }
const reorder: Exercise = { id: 'r1', type: 'reorder', prompt: 'I am happy', words: ['felice', 'sono', 'Io'], answer: ['Io', 'sono', 'felice'] }
const listening: Exercise = { id: 'l1', type: 'listening', spoken: 'Come stai?', answers: ['Come stai?'] }
const pronunciation: Exercise = { id: 'p1', type: 'pronunciation', phrase: 'Piacere', meaning: 'Nice to meet you' }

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
    expect(gradeExercise(listening, { kind: 'text', value: 'come stai' }, rules).grade).toBe('right')
  })

  it('carries the note of an accepted spelling and the almost of a typo', () => {
    const cosi: Exercise = { id: 'f2', type: 'fill', prompt: 'Va ___ bene.', answers: ['così'] }
    expect(gradeExercise(cosi, { kind: 'text', value: 'cosi' }, rules)).toEqual({ grade: 'right-note', note: 'accent' })
    const long: Exercise = { id: 't2', type: 'translate', prompt: 'Library', answers: ['biblioteca'] }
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
    expect(expectedAnswer(fill)).toBe('sono')
    expect(expectedAnswer(translate)).toBe('Buongiorno')
    expect(expectedAnswer(reorder)).toBe('Io sono felice')
    expect(expectedAnswer(listening)).toBe('Come stai?')
    expect(expectedAnswer(pronunciation)).toBe('Piacere')
  })
})
