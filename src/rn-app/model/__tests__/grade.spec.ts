import { describe, expect, it } from 'vitest'
import type { Exercise } from '../../../shared/content-schema.js'
import { expectedAnswer, gradeExercise, lessonScore } from '../grade.js'

const choice: Exercise = { id: 'c1', type: 'choice', prompt: 'Which one is "cat"?', options: ['cane', 'gatto', 'topo'], answer: 1 }
const fill: Exercise = { id: 'f1', type: 'fill', prompt: 'Io ___ uno studente.', answers: ['sono'] }
const translate: Exercise = { id: 't1', type: 'translate', prompt: 'Good morning', answers: ['Buongiorno', 'Buon giorno'] }
const reorder: Exercise = { id: 'r1', type: 'reorder', prompt: 'I am happy', words: ['felice', 'sono', 'Io'], answer: ['Io', 'sono', 'felice'] }
const listening: Exercise = { id: 'l1', type: 'listening', spoken: 'Come stai?', answers: ['Come stai?'] }
const pronunciation: Exercise = { id: 'p1', type: 'pronunciation', phrase: 'Piacere', meaning: 'Nice to meet you' }

describe('gradeExercise', () => {
  it('grades a choice by index and an unanswered choice as wrong', () => {
    expect(gradeExercise(choice, { kind: 'index', value: 1 })).toBe(true)
    expect(gradeExercise(choice, { kind: 'index', value: 0 })).toBe(false)
    expect(gradeExercise(choice, { kind: 'index', value: null })).toBe(false)
  })

  it('grades typed answers leniently (case, accents, punctuation) against any accepted answer', () => {
    expect(gradeExercise(fill, { kind: 'text', value: ' SONO ' })).toBe(true)
    expect(gradeExercise(translate, { kind: 'text', value: 'buon giorno!' })).toBe(true)
    expect(gradeExercise(translate, { kind: 'text', value: 'buonasera' })).toBe(false)
    expect(gradeExercise(listening, { kind: 'text', value: 'come stai' })).toBe(true)
  })

  it('grades a reorder by the built order', () => {
    expect(gradeExercise(reorder, { kind: 'words', value: ['Io', 'sono', 'felice'] })).toBe(true)
    expect(gradeExercise(reorder, { kind: 'words', value: ['sono', 'Io', 'felice'] })).toBe(false)
  })

  it('counts a self-assessed pronunciation as done, and never grades it from the wrong kind of answer', () => {
    expect(gradeExercise(pronunciation, { kind: 'done' })).toBe(true)
    expect(gradeExercise(choice, { kind: 'text', value: 'gatto' })).toBe(false)
    expect(gradeExercise(fill, { kind: 'index', value: 0 })).toBe(false)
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

describe('lessonScore', () => {
  it('is the share right, 0 for none', () => {
    expect(lessonScore([true, true, false, true])).toBe(0.75)
    expect(lessonScore([])).toBe(0)
  })
})
