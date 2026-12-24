import { describe, expect, it } from 'vitest'
import { recordAnswer } from '../../../../shared/progress.js'
import { isDueOn } from '../due.js'
import { parseMarker } from '../../../../shared/markers.js'
import { buildPlan } from '../plan.js'
import { standingsOf } from '../mistakes.js'
import { groupStats } from '../stats.js'
import { ALL, DAY, NOON, ZONE, answered, cardIdsOf, done, exerciseNamed, poolOfSize, withCards } from './world.js'

const train = (progress: Parameters<typeof recordAnswer>[0], ids: readonly string[], outcome: 'right' | 'wrong'): Parameters<typeof recordAnswer>[0] => ids.reduce((p, id) => recordAnswer(p, id, outcome, null, NOON, ZONE), progress)

describe('free training leaves no marker in a day', () => {
  it('an older phone reads a letter it does not know as no marker at all', () => {
    expect(parseMarker('W3/ex-01')).toBeNull()
    expect(parseMarker('R0/ex-01')).toBeNull()
  })
})

describe('today`s plan is not moved by free training', () => {
  const pool = poolOfSize(30)
  const start = withCards(answered(Object.fromEntries(pool.map((p) => [p.exercise.id, 'right' as const]))), ['a'], () => new Date('2030-03-09T08:00:00Z'))
  const input = { progress: start, pool, cardIds: cardIdsOf(['a']), day: DAY, zone: ZONE, minutes: 10 as const, activities: ALL }
  const ids = pool.map((p) => p.exercise.id)

  it('thirty exercises trained today leave the plan, its total and its done count as they were', () => {
    const before = buildPlan(input)
    const trained = train(start, ids, 'right')
    const after = buildPlan({ ...input, progress: trained })
    expect(after).toEqual(before)
    expect(after.done).toBe(0)
  })

  it('and does not finish it: the day is finished only by its own answers', () => {
    const trained = train(start, ids, 'right')
    const plan = buildPlan({ ...input, progress: trained })
    expect(groupStats(plan, trained, DAY).every((g) => g.done === 0)).toBe(true)
  })

  it('what the daily review wrote is still counted when training answered beside it', () => {
    const plan0 = buildPlan(input)
    const first = plan0.groups.flatMap((g) => g.entries).find((e) => e.kind === 'exercise')
    expect(first).toBeDefined()
    const both = train(done(start, DAY, [{ kind: 'right', id: first?.id ?? '', run: 0 }]), ['ex-30'], 'right')
    expect(buildPlan({ ...input, progress: both }).done).toBe(1)
  })

  it('a mistake trained right twice today is still in today`s plan, and off the list that asks for the day after', () => {
    const wrong = answered({ 'ex-01': 'wrong' })
    const poolOne = [{ exercise: exerciseNamed(1), lessonId: 'lesson-1', level: 'A1' as const }]
    const trained = train(wrong, ['ex-01', 'ex-01'], 'right')
    expect(standingsOf(trained, poolOne, DAY).get('ex-01')?.mistake).toBe(true)
    expect(standingsOf(trained, poolOne, '2030-03-11').get('ex-01')?.mistake).toBe(false)
  })
})

describe('what training says about a mistake', () => {
  const pool = [{ exercise: exerciseNamed(1), lessonId: 'lesson-1', level: 'A1' as const }]
  const start = answered({ 'ex-01': 'wrong' })

  it('one right answer is not enough; two in a row take it off the list', () => {
    expect(standingsOf(train(start, ['ex-01'], 'right'), pool, '2030-03-11').get('ex-01')?.mistake).toBe(true)
    expect(standingsOf(train(start, ['ex-01', 'ex-01'], 'right'), pool, '2030-03-11').get('ex-01')?.mistake).toBe(false)
  })

  it('a wrong answer puts a right lesson answer on the list, with what was shown', () => {
    const trained = recordAnswer(answered({ 'ex-01': 'right' }), 'ex-01', 'wrong', 'Ich fahre mit den Zug.', NOON, ZONE)
    const standing = standingsOf(trained, pool, '2030-03-11').get('ex-01')
    expect(standing?.mistake).toBe(true)
    expect(standing?.wrong).toBe('Ich fahre mit den Zug.')
  })

  it('an older phone`s R and W markers are still read as the answers they were', () => {
    const marked = done(answered({ 'ex-01': 'right' }), '2030-03-09', [])
    expect(standingsOf({ ...marked, daily: { '2030-03-09': ['W0/ex-01'] } }, pool, DAY).get('ex-01')?.mistake).toBe(true)
  })
})

describe('being due', () => {
  const card = { due: '2030-03-10T23:30:00.000Z' }
  it('is the day of the card`s due date in the zone, the rule the plan uses', () => {
    expect(isDueOn(card, '2030-03-10', 'UTC')).toBe(true)
    expect(isDueOn(card, '2030-03-09', 'UTC')).toBe(false)
    expect(isDueOn(card, '2030-03-10', 'Asia/Tokyo')).toBe(false)
    expect(isDueOn(card, '2030-03-11', 'Asia/Tokyo')).toBe(true)
  })
})
