import { describe, expect, it } from 'vitest'
import { ItemSchema } from '../item.js'
import { ExerciseSchema } from '../exercise.js'
import { LessonSchema, lessonShapeProblems } from '../lesson.js'
import { sampleUnit } from './sample.js'

const lesson = () => {
  const l = sampleUnit().lessons[0]
  if (l === undefined) throw new Error('lesson')
  return l
}

describe('content schema v2', () => {
  it('accepts the sample lesson', () => {
    expect(LessonSchema.safeParse(lesson()).success).toBe(true)
  })

  it('reads an item by kind and then by part of speech', () => {
    const noun = lesson().items.find((i) => i.id === 'hund')
    const verb = lesson().items.find((i) => i.id === 'aufstehen')
    expect(noun).toMatchObject({ kind: 'word', pos: 'noun' })
    expect(verb).toMatchObject({ kind: 'word', pos: 'verb' })
  })

  it('lets a choice say which language its options are in, and loads one that does not', () => {
    const choice = lesson().exercises.find((e) => e.type === 'choice')
    if (choice === undefined || choice.type !== 'choice') throw new Error('choice')
    const { optionsIn: _dropped, ...older } = choice
    expect(ExerciseSchema.safeParse(older).success).toBe(true)
    for (const optionsIn of ['learned', 'known', 'neither']) expect(ExerciseSchema.safeParse({ ...older, optionsIn }).data).toMatchObject({ optionsIn })
    expect(ExerciseSchema.safeParse({ ...older, optionsIn: 'german' }).success).toBe(false)
  })

  it('refuses a noun field on a verb', () => {
    const verb = lesson().items.find((i) => i.id === 'aufstehen')
    expect(ItemSchema.safeParse({ ...verb, gender: 'masculine' }).success).toBe(false)
    expect(ItemSchema.safeParse({ ...verb, pos: 'verb', kind: 'idiom' }).success).toBe(false)
  })

  it('refuses an idiom without a register and one with an equivalent marked none', () => {
    const idiom = {
      kind: 'idiom', id: 'x', term: 'x y', meaning: 'm', level: 'A1', topics: [], literal: 'l', equivalent: 'e', equivalence: 'none', usage: 'u',
      examples: [{ text: 'a', translation: 'b' }, { text: 'c', translation: 'd' }],
    }
    expect(ItemSchema.safeParse(idiom).success).toBe(false)
    expect(ItemSchema.safeParse({ ...idiom, register: 'neutral' }).success).toBe(false)
  })

  it('refuses a lesson with fewer than 10 exercises or fewer than 4 types', () => {
    const l = lesson()
    expect(lessonShapeProblems(LessonSchema.parse({ ...l, exercises: l.exercises.slice(0, 9) }))).not.toEqual([])
    const one = l.exercises.filter((e) => e.type === 'choice')
    const first = one[0]
    if (first === undefined) throw new Error('choice')
    expect(lessonShapeProblems(LessonSchema.parse({ ...l, exercises: Array.from({ length: 10 }, (_, i) => ({ ...first, id: `c-${i}` })) }))).not.toEqual([])
  })

  it('refuses an exercise without an explanation', () => {
    const first = lesson().exercises[0]
    expect(ExerciseSchema.safeParse({ ...first, explanation: undefined }).success).toBe(false)
  })

  it('refuses a reorder order that is not a permutation of the answer', () => {
    const reorder = lesson().exercises.find((e) => e.type === 'reorder')
    expect(ExerciseSchema.safeParse({ ...reorder, orders: [['Der', 'Hund', 'nicht']] }).success).toBe(false)
  })
})
