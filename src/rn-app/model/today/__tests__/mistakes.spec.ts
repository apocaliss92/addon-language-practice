import { describe, expect, it } from 'vitest'
import { markExercise, startRepeat } from '../../../../shared/progress.js'
import { standingsOf } from '../mistakes.js'
import { buildPlan } from '../plan.js'
import { ALL, DAY, NOON, ZONE, answered as answeredInWorld, done, poolOfSize } from './world.js'

/** What an older app left: lesson answers and markers, and no mistakes list. */
const answered = (outcomes: Parameters<typeof answeredInWorld>[0]): ReturnType<typeof answeredInWorld> => ({ ...answeredInWorld(outcomes), mistakes: {} })

const pool = poolOfSize(4)
const mistakeOf = (progress: Parameters<typeof standingsOf>[0], id: string, day = DAY): boolean | undefined => standingsOf(progress, pool, day).get(id)?.mistake

describe('what a mistake is, and how long it is remembered', () => {
  it('is an exercise whose last recorded answer is wrong', () => {
    const progress = answered({ 'ex-01': 'wrong', 'ex-02': 'right', 'ex-03': 'skipped' })
    expect(mistakeOf(progress, 'ex-01')).toBe(true)
    expect(mistakeOf(progress, 'ex-02')).toBe(false)
    expect(mistakeOf(progress, 'ex-03')).toBe(false)
    expect(standingsOf(progress, pool, DAY).get('ex-03')?.seen).toBe(false)
    expect(standingsOf(progress, pool, DAY).get('ex-04')?.seen).toBe(false)
  })

  it('leaves the list once it is done right in a review, and returns when it is done wrong', () => {
    const start = answered({ 'ex-01': 'wrong' })
    const cleared = done(start, '2030-03-05', [{ kind: 'right', id: 'ex-01', run: 0 }])
    expect(mistakeOf(cleared, 'ex-01')).toBe(false)
    const again = done(cleared, '2030-03-07', [{ kind: 'wrong', id: 'ex-01', run: 0 }])
    expect(mistakeOf(again, 'ex-01')).toBe(true)
  })

  it('a wrong review answer makes a mistake of an exercise the lesson had right', () => {
    const progress = done(answered({ 'ex-01': 'right' }), '2030-03-05', [{ kind: 'wrong', id: 'ex-01', run: 0 }])
    expect(mistakeOf(progress, 'ex-01')).toBe(true)
  })

  it('a skipped or ungraded review answer changes nothing', () => {
    const progress = done(answered({ 'ex-01': 'wrong' }), '2030-03-05', [{ kind: 'skipped', id: 'ex-01', run: 0 }])
    expect(mistakeOf(progress, 'ex-01')).toBe(true)
  })

  it('a later lesson run outranks an older review: a right review of run 0, then a wrong answer in run 1', () => {
    let progress = answered({ 'ex-01': 'right', 'ex-02': 'right' })
    progress = done(progress, '2030-03-05', [{ kind: 'right', id: 'ex-01', run: 0 }])
    progress = startRepeat(progress, 'lesson-1', ['ex-01', 'ex-02'], NOON)
    progress = markExercise(progress, 'lesson-1', 'ex-01', 'wrong', NOON, ZONE, ['ex-01', 'ex-02'])
    expect(mistakeOf(progress, 'ex-01', '2030-03-11')).toBe(true)
  })

  it('reads the earlier runs when the current one has not reached the exercise yet', () => {
    let progress = answered({ 'ex-01': 'wrong', 'ex-02': 'right' })
    progress = startRepeat(progress, 'lesson-1', ['ex-01', 'ex-02'], NOON)
    expect(mistakeOf(progress, 'ex-01')).toBe(true)
  })

  it('does not read today: answering moves an exercise nowhere', () => {
    const start = answered({ 'ex-01': 'wrong' })
    const after = done(start, DAY, [{ kind: 'right', id: 'ex-01', run: 0 }])
    expect(mistakeOf(after, 'ex-01')).toBe(true)
    const before = buildPlan({ progress: start, pool, cardIds: new Set(), day: DAY, zone: ZONE, minutes: 10, activities: ALL })
    const later = buildPlan({ progress: after, pool, cardIds: new Set(), day: DAY, zone: ZONE, minutes: 10, activities: ALL })
    expect(later.groups[1]?.entries.map((e) => e.id)).toEqual(before.groups[1]?.entries.map((e) => e.id))
  })

  it('a right review is remembered for the 60 days `daily` keeps: after that the lesson`s wrong answer is read again', () => {
    const start = done(answered({ 'ex-01': 'wrong' }), '2029-10-01', [{ kind: 'right', id: 'ex-01', run: 0 }])
    expect(mistakeOf(start, 'ex-01', '2029-10-02')).toBe(false)
    const days = Array.from({ length: 61 }, (_, i) => new Date(Date.parse('2029-10-02T00:00:00Z') + i * 86_400_000).toISOString().slice(0, 10))
    const crowded = days.reduce((p, day) => done(p, day, [{ kind: 'right', id: 'ex-02', run: 0 }]), start)
    expect(crowded.daily['2029-10-01']).toBeUndefined()
    expect(mistakeOf(crowded, 'ex-01', '2030-01-01')).toBe(true)
  })
})
