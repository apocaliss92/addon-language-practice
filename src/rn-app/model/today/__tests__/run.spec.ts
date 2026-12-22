import { describe, expect, it } from 'vitest'
import { RATING } from '../../../../shared/fsrs.js'
import { recordReviewMinutes } from '../../../../shared/progress.js'
import { LONGEST_GAP_MS, minutesOf, startClock, tick } from '../active.js'
import { addSitting, minutesOnThisPhone } from '../minutes.js'
import { buildPlan } from '../plan.js'
import { afterTurn, firstClaim, settleTurn, turnsOf, type Turn } from '../run.js'
import { weekOf } from '../week.js'
import { ALL, DAY, NOON, ZONE, answered, cardIdsOf, done, poolOfSize, withCards } from './world.js'

const turn = (group: Turn['group'], id: string, kind: Turn['kind'] = 'exercise', again = false): Turn => ({ kind, id, group, again })

describe('a sitting`s queue', () => {
  it('holds what is not done, in the plan`s order', () => {
    const start = withCards(answered(Object.fromEntries(poolOfSize(6).map((p) => [p.exercise.id, 'right' as const]))), ['a', 'b'], () => new Date('2030-03-09T08:00:00Z'))
    const input = { progress: start, pool: poolOfSize(6), cardIds: cardIdsOf(['a', 'b']), day: DAY, zone: ZONE, minutes: 10 as const, activities: ALL }
    const plan = buildPlan(input)
    const half = done(start, DAY, [{ kind: 'card', id: 'a:recognise' }])
    const left = turnsOf(buildPlan({ ...input, progress: half }))
    expect(left.map((t) => t.id)).not.toContain('a:recognise')
    expect(left).toHaveLength(plan.total - 1)
    expect(left[0]).toMatchObject({ kind: 'card', group: 'due' })
  })

  it('puts a card rated No at the end of its group, once', () => {
    const queue = [turn('due', 'c1', 'card'), turn('due', 'c2', 'card'), turn('mistakes', 'e1'), turn('rest', 'e2')]
    const after = afterTurn(queue, RATING.again)
    expect(after.map((t) => `${t.id}${t.again ? '*' : ''}`)).toEqual(['c2', 'c1*', 'e1', 'e2'])
    // the second time No is not asked again
    expect(afterTurn(after.slice(1), RATING.again).map((t) => t.id)).toEqual(['e1', 'e2'])
  })

  it('moves on after any other answer, and after an exercise', () => {
    const queue = [turn('due', 'c1', 'card'), turn('rest', 'e2')]
    expect(afterTurn(queue, RATING.good).map((t) => t.id)).toEqual(['e2'])
    expect(afterTurn([turn('mistakes', 'e1'), turn('rest', 'e2')], null).map((t) => t.id)).toEqual(['e2'])
  })

  it('puts the returning card at the end of the sitting when its group is the last', () => {
    expect(afterTurn([turn('rest', 'c1', 'card')], RATING.again).map((t) => t.id)).toEqual(['c1'])
  })
})

describe('the minutes of a sitting', () => {
  it('counts the gaps between answers, each at most 90 seconds', () => {
    let clock = startClock(0)
    clock = tick(clock, 30_000)
    clock = tick(clock, 30_000 + 3_600_000)
    expect(clock.ms).toBe(30_000 + LONGEST_GAP_MS)
    expect(minutesOf(clock)).toBe(2)
    expect(minutesOf(startClock(5))).toBe(0)
  })

  it('adds to what this phone did that day, and to nothing of another day', () => {
    const start = recordReviewMinutes(answered({}), DAY, 'phone', 4, NOON)
    expect(minutesOnThisPhone(addSitting(start, DAY, 'phone', 3, NOON), DAY, 'phone')).toBe(7)
    expect(minutesOnThisPhone(addSitting(start, '2030-03-11', 'phone', 3, NOON), '2030-03-11', 'phone')).toBe(3)
    expect(addSitting(start, DAY, 'phone', 0, NOON)).toBe(start)
  })
})

describe('the week row', () => {
  it('is Monday to Sunday around today, with the days practised', () => {
    const week = weekOf({ days: ['2030-03-04', '2030-03-05', '2030-03-10'] }, '2030-03-07')
    expect(week.map((c) => c.day)).toEqual(['2030-03-04', '2030-03-05', '2030-03-06', '2030-03-07', '2030-03-08', '2030-03-09', '2030-03-10'])
    expect(week.map((c) => c.practised)).toEqual([true, true, false, false, false, false, true])
    expect(week.find((c) => c.today)?.day).toBe('2030-03-07')
    expect(week.filter((c) => c.future).map((c) => c.day)).toEqual(['2030-03-08', '2030-03-09', '2030-03-10'])
    expect(week[0]?.weekday).toBe(1)
    expect(week[6]?.weekday).toBe(0)
  })

  it('puts a Sunday at the end of its own week', () => {
    expect(weekOf({ days: [] }, '2030-03-10')[6]?.today).toBe(true)
  })
})

describe('a turn is settled once', () => {
  const queue = [turn('due', 'c1', 'card'), turn('due', 'c2', 'card'), turn('rest', 'e1')]

  it('a second settle of the same turn (a double tap) drops nothing', () => {
    const first = queue[0]
    if (first === undefined) throw new Error('no turn')
    const once = settleTurn(queue, first, RATING.good)
    expect(once.map((t) => t.id)).toEqual(['c2', 'e1'])
    expect(settleTurn(once, first, RATING.good).map((t) => t.id)).toEqual(['c2', 'e1'])
  })

  it('a card rated No twice in a row by a double tap is put back once', () => {
    const first = queue[0]
    if (first === undefined) throw new Error('no turn')
    const once = settleTurn(queue, first, RATING.again)
    expect(settleTurn(once, first, RATING.again).map((t) => `${t.id}${t.again ? '*' : ''}`)).toEqual(['c2', 'c1*', 'e1'])
  })

  it('claims what happens on a turn once: the rating, the outcome', () => {
    const claimed = new Set<string>()
    const first = queue[0]
    if (first === undefined) throw new Error('no turn')
    expect(firstClaim(claimed, 'rate', first)).toBe(true)
    expect(firstClaim(claimed, 'rate', first)).toBe(false)
    expect(firstClaim(claimed, 'outcome', first)).toBe(true)
    // the same card asked a second time is another turn
    expect(firstClaim(claimed, 'rate', { ...first, again: true })).toBe(true)
  })
})
