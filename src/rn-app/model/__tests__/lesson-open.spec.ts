import { describe, expect, it } from 'vitest'
import * as make from './make.js'
import { emptyProgress, markExercise } from '../../../shared/progress.js'
import { openLesson } from '../lesson-open.js'

const NOW = new Date('2026-03-10T08:00:00.000Z')
const lesson = [make.fill('a', 'a ___', ['b']), make.pronunciation('p', 'Ciao', 'Hello'), make.listening('l', 'Ciao', ['x', 'y'], 0), make.fill('b', 'b ___', ['c'])]
const none = { speak: false, recognise: false }
const all = { speak: true, recognise: true }

describe('opening a lesson (what runs when the player mounts)', () => {
  it('drops the hidden exercises and stores nothing for them', () => {
    const open = openLesson(lesson, undefined, none, 3)
    expect(open.step.session.queue).toEqual(['a', 'b'])
    expect(open.step.settled).toEqual([])
  })

  it('a lesson with only hidden exercises opens already over', () => {
    expect(openLesson([lesson[1]!, lesson[2]!], undefined, none, 3).over).toBe(true)
  })

  it('resumes after the answered exercises, with the skip the learner made still holding', () => {
    let p = emptyProgress('it-de', NOW)
    const ids = lesson.map((e) => e.id)
    p = markExercise(p, 'L', 'a', 'right', NOW, 'Europe/Rome', ids)
    p = markExercise(p, 'L', 'p', 'skipped', NOW, 'Europe/Rome', ids)
    const open = openLesson(lesson, p.completed.L, all, 3)
    expect(open.step.session.queue).toEqual(['l', 'b'])
    expect(open.step.session.skipped).toEqual(['speaking'])
    expect(open.step.settled).toEqual([])
  })

  it('resumes past an exercise whose wrong first attempt was stored: it is not asked as a fresh first attempt', () => {
    const p = markExercise(emptyProgress('it-de', NOW), 'L', 'a', 'wrong', NOW, 'Europe/Rome', ['a', 'b'])
    expect(openLesson([lesson[0]!, lesson[3]!], p.completed.L, none, 3).step.session.queue).toEqual(['b'])
  })
})
