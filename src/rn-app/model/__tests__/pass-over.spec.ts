import { describe, expect, it } from 'vitest'
import { emptyProgress, closePassedRun, lessonScoreOf, markExercise, startRepeat, type LessonOutcome, type Progress } from '../../../shared/progress.js'
import { currentExercise, goBack, passOver, recordResult, startSession, summarise } from '../session.js'
import * as make from './make.js'

const NOW = new Date('2026-03-10T08:00:00.000Z')
const lesson = [make.fill('a', '___', ['x']), make.pronunciation('b', 'Ciao', 'Hello'), make.pronunciation('c', 'Ciao', 'Hello')]
const IDS = lesson.map((e) => e.id)
const mark = (p: Progress, outcomes: Readonly<Record<string, LessonOutcome>>): Progress => Object.entries(outcomes).reduce((q, [id, o]) => markExercise(q, 'l', id, o, NOW, 'Europe/Rome', IDS), p)

describe('an exercise passed over', () => {
  it('leaves the queue alone: the others of its group are still asked and no group is skipped', () => {
    const next = passOver(passOver(startSession(lesson)))
    expect(currentExercise(next)?.id).toBe('c')
    expect(next.skipped).toEqual([])
    expect(next.first).toEqual({})
  })

  it('is counted apart: not right, not wrong, not skipped, and with nothing answered there is no score', () => {
    const over = lesson.reduce((s) => passOver(s), startSession(lesson))
    expect(summarise(over)).toMatchObject({ score: null, right: 0, wrong: 0, skipped: 0, passed: 3 })
  })

  it('keeps the wrong first answer of one that was coming back', () => {
    const wrong = recordResult(startSession([lesson[0]!]), 'wrong').session
    expect(summarise(passOver(wrong))).toMatchObject({ wrong: 1, passed: 0, recovered: 0 })
  })

  it('comes back in its place, once, and an answer closes the way back', () => {
    const two = passOver(passOver(startSession(lesson)))
    expect(goBack(goBack(two)).queue).toEqual(IDS)
    expect(goBack(startSession(lesson)).queue).toEqual(IDS)
    const answered = recordResult(passOver(startSession(lesson)), 'right').session
    expect(goBack(answered)).toBe(answered)
  })
})

describe('closing a repeat with exercises passed over', () => {
  const done = mark(emptyProgress('it-de', NOW), { a: 'right', b: 'right', c: 'wrong' })
  it('starts the next run and leaves the best result as it was', () => {
    const partial = mark(startRepeat(done, 'l', IDS, NOW), { a: 'wrong' })
    const closed = closePassedRun(partial, 'l', IDS, NOW)
    expect(closed.completed.l).toMatchObject({ run: 2, outcomes: {}, finished: true })
    expect(lessonScoreOf(closed, 'l', IDS)).toBeCloseTo(2 / 3)
  })
  it('touches neither a lesson never finished, nor a whole run, nor one with no answer', () => {
    const half = mark(emptyProgress('it-de', NOW), { a: 'right' })
    expect(closePassedRun(half, 'l', IDS, NOW)).toBe(half)
    expect(closePassedRun(done, 'l', IDS, NOW)).toBe(done)
    const fresh = startRepeat(done, 'l', IDS, NOW)
    expect(closePassedRun(fresh, 'l', IDS, NOW)).toBe(fresh)
  })
})
