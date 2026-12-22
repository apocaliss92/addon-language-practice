import { describe, expect, it } from 'vitest'
import * as make from './make.js'
import { emptyProgress, markExercise, runComplete, startRepeat, type LessonOutcome, type Progress } from '../../../shared/progress.js'
import { askableIds, shownIds } from '../lesson-ids.js'
import { lessonStart } from '../lesson-start.js'

const NOW = new Date('2026-03-10T08:00:00.000Z')
const exercises = [make.fill('a', 'a ___', ['b']), make.fill('b', 'b ___', ['c']), make.pronunciation('p', 'Ciao', 'Hello'), make.fill('c', 'c ___', ['d']), make.listening('l', 'Ciao', ['x', 'y'], 0)]
const none = { speak: false, recognise: false }
const all = { speak: true, recognise: true }

/** What a device with `caps` writes as the learner answers: it passes the ids it can ask as the lesson's size. */
const written = (caps: typeof none, outcomes: Readonly<Record<string, LessonOutcome>>): Progress => {
  const ids = shownIds(exercises, caps)
  return Object.entries(outcomes).reduce((p, [id, o]) => markExercise(p, 'L', id, o, NOW, 'Europe/Rome', ids), emptyProgress('it-de', NOW))
}

describe('the exercise ids a lesson is counted over', () => {
  it('leaves out what the device does not show, and counts everything once it can', () => {
    expect(askableIds(undefined, exercises, none)).toEqual(['a', 'b', 'c'])
    expect(askableIds(undefined, exercises, all)).toEqual(['a', 'b', 'p', 'c', 'l'])
  })

  it('a lesson finished without speech is complete, and stays complete when speech comes', () => {
    const p = written(none, { a: 'right', b: 'wrong', c: 'right' })
    const record = p.completed.L
    expect(runComplete(record, askableIds(record, exercises, none))).toBe(true)
    expect(runComplete(record, askableIds(record, exercises, all))).toBe(true)
    expect(lessonStart(record, askableIds(record, exercises, all)).kind).toBe('repeat')
  })

  it('a lesson half-done without speech asks the spoken exercises once speech comes', () => {
    const record = written(none, { a: 'right', b: 'right' }).completed.L
    expect(runComplete(record, askableIds(record, exercises, none))).toBe(false)
    expect(askableIds(record, exercises, all)).toEqual(['a', 'b', 'p', 'c', 'l'])
    expect(lessonStart(record, askableIds(record, exercises, all))).toMatchObject({ kind: 'resume', doneIds: ['a', 'b'] })
  })

  it('a lesson half-done WITH speech is not complete without its spoken exercises', () => {
    const record = written(all, { a: 'right', b: 'right', c: 'right' }).completed.L
    expect(runComplete(record, askableIds(record, exercises, all))).toBe(false)
  })

  it('a repeat of a lesson finished without speech starts a new run over the same ids', () => {
    const p = written(none, { a: 'right', b: 'right', c: 'right' })
    const again = startRepeat(p, 'L', askableIds(p.completed.L, exercises, none), NOW)
    expect(again.completed.L?.run).toBe(1)
  })
})
