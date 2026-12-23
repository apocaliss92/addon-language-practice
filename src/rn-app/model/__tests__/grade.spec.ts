import { describe, expect, it } from 'vitest'
import * as make from './make.js'
import { ExerciseSchema } from '../../../shared/content/exercise.js'
import { expectedAnswer, gradeExercise, isRight, rightIndexOf, type GenderLabel } from '../grade.js'

const label: GenderLabel = (g) => `<${g}>`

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

  it('a pronunciation is right when the phone understood every word, and otherwise never wrong', () => {
    expect(gradeExercise(pronunciation, { kind: 'spoken', complete: true }, rules).grade).toBe('right')
    expect(gradeExercise(pronunciation, { kind: 'spoken', complete: false }, rules).grade).toBe('ungraded')
    expect(isRight('ungraded')).toBe(false)
    expect(gradeExercise(choice, { kind: 'text', value: 'gatto' }, rules).grade).toBe('wrong')
    expect(gradeExercise(fill, { kind: 'index', value: 0 }, rules).grade).toBe('wrong')
  })
})

describe('expectedAnswer', () => {
  it('names the answer to show after a wrong one, per type', () => {
    expect(expectedAnswer(choice, label)).toBe('gatto')
    expect(expectedAnswer(fill, label)).toBe('Io sono uno studente.')
    expect(expectedAnswer(translate, label)).toBe('Buongiorno')
    expect(expectedAnswer(reorder, label)).toBe('Io sono felice')
    expect(expectedAnswer(listening, label)).toBe('How are you?')
    expect(expectedAnswer(dictation, label)).toBe('Come stai?')
    expect(expectedAnswer(pronunciation, label)).toBe('Piacere')
  })
})

describe('the format review: reorder tiles and two genders', () => {
  const tiles = { ...make.reorder('r2', 'Vado oggi', ['gehe', 'heute', 'Ich'], ['Ich', 'gehe', 'heute']), orders: [['Heute', 'gehe', 'ich']] }
  it('accepts a second order of tiles, the capital of its first tile included', () => {
    expect(gradeExercise(tiles, { kind: 'words', value: ['heute', 'gehe', 'Ich'] }, rules).grade).toBe('right')
    expect(gradeExercise(tiles, { kind: 'words', value: ['gehe', 'heute', 'Ich'] }, rules).grade).toBe('wrong')
  })
  it('compares a tile that holds two words as one tile', () => {
    const phrase = make.reorder('r3', 'Ho dormito bene', ['bene', 'ha dormito', 'Er'], ['Er', 'ha dormito', 'bene'])
    expect(gradeExercise(phrase, { kind: 'words', value: ['Er', 'Ha Dormito', 'bene'] }, rules).grade).toBe('right')
    // The same words cut into other tiles are not the tiles of the answer, even with as many tiles.
    expect(gradeExercise(phrase, { kind: 'words', value: ['Er ha', 'dormito', 'bene'] }, rules).grade).toBe('wrong')
    expect(gradeExercise(phrase, { kind: 'words', value: ['Er', 'ha', 'dormito', 'bene'] }, rules).grade).toBe('wrong')
    expect(expectedAnswer(phrase, label)).toBe('Er ha dormito bene')
  })
  it('accepts either gender of a noun with two', () => {
    const gender = ExerciseSchema.parse({ id: 'g', items: ['joghurt'], skill: 'reading', activity: 'cards', explanation: 'x', type: 'gender', noun: 'Joghurt', answer: 'masculine', alsoAnswer: 'neuter' })
    expect(gradeExercise(gender, { kind: 'gender', value: 'neuter' }, rules).grade).toBe('right')
    expect(gradeExercise(gender, { kind: 'gender', value: 'feminine' }, rules).grade).toBe('wrong')
  })
})

describe('match and reading', () => {
  const pairs = make.match('m', [['der Zug', 'il treno'], ['das Gleis', 'il binario'], ['die Verspätung', 'il ritardo']])
  const passage = make.reading('rd', 'Anna fährt nach Köln.', [
    { prompt: 'Wohin?', options: ['Köln', 'Bonn'], answer: 0 },
    { prompt: 'Womit?', options: ['Bus', 'Zug'], answer: 1 },
  ])
  it('grades a match right only when every left word has its own right word', () => {
    expect(gradeExercise(pairs, { kind: 'pairs', value: [0, 1, 2] }, rules).grade).toBe('right')
    expect(gradeExercise(pairs, { kind: 'pairs', value: [1, 0, 2] }, rules).grade).toBe('wrong')
    expect(gradeExercise(pairs, { kind: 'pairs', value: [0, 1, null] }, rules).grade).toBe('wrong')
    expect(gradeExercise(pairs, { kind: 'index', value: 0 }, rules).grade).toBe('wrong')
  })
  it('grades a reading right only when every question is', () => {
    expect(gradeExercise(passage, { kind: 'answers', value: [0, 1] }, rules).grade).toBe('right')
    expect(gradeExercise(passage, { kind: 'answers', value: [0, 0] }, rules).grade).toBe('wrong')
    expect(gradeExercise(passage, { kind: 'answers', value: [0, null] }, rules).grade).toBe('wrong')
  })
  it('shows the pairs, or the right option of each question, as the answer', () => {
    expect(expectedAnswer(pairs, label)).toBe('der Zug - il treno, das Gleis - il binario, die Verspätung - il ritardo')
    expect(expectedAnswer(passage, label)).toBe('Köln, Zug')
  })
})

describe('the expected answer of a gender exercise', () => {
  it('is the gender written out, never the raw enum, in a three-gender language and a two-class one', () => {
    expect(expectedAnswer(make.gender('g1', 'Verspätung', 'feminine'), label)).toBe('<feminine>')
    expect(expectedAnswer(make.gender('g2', 'huis', 'neuter'), label)).toBe('<neuter>')
    expect(expectedAnswer(make.gender('g3', 'kat', 'common'), label)).toBe('<common>')
  })
  it('names both genders when a noun has two', () => {
    const two = ExerciseSchema.parse({ id: 'g', items: [], skill: 'reading', activity: 'cards', explanation: 'x', type: 'gender', noun: 'Joghurt', answer: 'masculine', alsoAnswer: 'neuter' })
    expect(expectedAnswer(two, label)).toBe('<masculine> / <neuter>')
  })
})

describe('rightIndexOf', () => {
  it('is the right option of a pick-one exercise and null for anything else', () => {
    expect(rightIndexOf(choice)).toBe(1)
    expect(rightIndexOf(listening)).toBe(0)
    expect(rightIndexOf(fill)).toBeNull()
  })
})
