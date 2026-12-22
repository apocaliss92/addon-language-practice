import { describe, expect, it } from 'vitest'
import * as make from './make.js'
import type { Lesson } from '../../../shared/content-schema.js'
import { emptyProgress, markExercise, type LessonOutcome, type Progress } from '../../../shared/progress.js'
import { lessonResult, nextLesson } from '../lesson-result.js'

const NOW = new Date('2026-03-10T08:00:00.000Z')
const none = { speak: false, recognise: false }
const exercises = [make.fill('a', 'a ___', ['b']), make.fill('b', 'b ___', ['c']), make.pronunciation('p', 'Ciao', 'Hello'), make.listening('l', 'Ciao', ['x', 'y'], 0), make.fill('c', 'c ___', ['d'])]
const lessonOf = (id: string): Lesson => ({ id, title: id, canDo: 'Can do', topic: 'personal', grammar: 'g', intro: { text: 't', examples: [] }, items: [], exercises })

const progressWith = (outcomes: Readonly<Record<string, LessonOutcome>>): Progress => {
  let p = emptyProgress('it-de', NOW)
  for (const [id, outcome] of Object.entries(outcomes)) p = markExercise(p, 'L1', id, outcome, NOW, 'Europe/Rome', exercises.map((e) => e.id))
  return p
}

describe('lessonResult', () => {
  it('counts right and wrong of the whole lesson, and lists what to review', () => {
    const r = lessonResult(progressWith({ a: 'right', b: 'wrong', p: 'skipped', l: 'skipped', c: 'right' }), lessonOf('L1'), none)
    expect(r).toMatchObject({ right: 2, wrong: 1, skipped: 0 })
    expect(r.review.map((e) => e.id)).toEqual(['b'])
  })

  it('does not count a skip of an exercise that was never shown, and never counts a skip as wrong', () => {
    const r = lessonResult(progressWith({ a: 'right', b: 'skipped', p: 'skipped', c: 'right' }), lessonOf('L1'), none)
    expect(r).toMatchObject({ right: 2, wrong: 0, skipped: 1 })
    expect(r.review).toEqual([])
  })

  it('counts a skip of an exercise the device could do as the learner\'s own skip', () => {
    const r = lessonResult(progressWith({ p: 'skipped' }), lessonOf('L1'), { speak: false, recognise: true })
    expect(r.skipped).toBe(1)
  })

  it('is empty for a lesson with no record', () => {
    expect(lessonResult(emptyProgress('it-de', NOW), lessonOf('L1'), none)).toMatchObject({ right: 0, wrong: 0, skipped: 0, review: [] })
  })
})

describe('nextLesson', () => {
  const module = (id: string, lessons: readonly string[]): { readonly id: string; readonly units: readonly { readonly lessons: readonly Lesson[] }[] } => ({ id, units: [{ lessons: lessons.map(lessonOf) }] })
  const levels = [module('a1', ['L1', 'L2']), module('a2', ['L3'])]
  it('is the lesson after this one, across units and levels', () => {
    expect(nextLesson(levels, 'L1')?.id).toBe('L2')
    expect(nextLesson(levels, 'L2')?.id).toBe('L3')
  })
  it('is null after the last lesson, or for a lesson that is not in the path', () => {
    expect(nextLesson(levels, 'L3')).toBeNull()
    expect(nextLesson(levels, 'zzz')).toBeNull()
  })
})
