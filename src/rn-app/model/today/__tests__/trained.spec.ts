import { describe, expect, it } from 'vitest'
import { MAX_DAILY_BLOCKS, completeReview } from '../../../../shared/progress.js'
import { isDueOn } from '../due.js'
import { markerText, markersOf, parseMarker, isReviewMarker } from '../markers.js'
import { buildPlan } from '../plan.js'
import { standingsOf } from '../mistakes.js'
import { groupStats } from '../stats.js'
import { ALL, DAY, NOON, ZONE, answered, cardIdsOf, done, exerciseNamed, poolOfSize, withCards } from './world.js'

describe('a marker of free training', () => {
  it('is written and read back, and is not a marker of the daily review', () => {
    const text = markerText({ kind: 'trainedWrong', id: 'ex-01', run: 3 })
    expect(text).toBe('W3/ex-01')
    expect(parseMarker('W3/ex-01')).toEqual({ kind: 'trainedWrong', id: 'ex-01', run: 3 })
    expect(parseMarker('R0/ex-01')).toEqual({ kind: 'trainedRight', id: 'ex-01', run: 0 })
    expect(isReviewMarker({ kind: 'trainedRight', id: 'x', run: 0 })).toBe(false)
    expect(isReviewMarker({ kind: 'right', id: 'x', run: 0 })).toBe(true)
  })

  it('an older phone reads it as no marker at all', () => {
    expect(markersOf(['W3/ex-01', 'c/a:recognise']).map((m) => m.kind)).toEqual(['trainedWrong', 'card'])
    // the old reader only knew r w s u c: an unknown letter is dropped, which is what parseMarker does with any other text
    expect(parseMarker('X3/ex-01')).toBeNull()
  })
})

describe('today`s plan is not moved by free training', () => {
  const pool = poolOfSize(30)
  const start = withCards(answered(Object.fromEntries(pool.map((p) => [p.exercise.id, 'right' as const]))), ['a'], () => new Date('2030-03-09T08:00:00Z'))
  const input = { progress: start, pool, cardIds: cardIdsOf(['a']), day: DAY, zone: ZONE, minutes: 10 as const, activities: ALL }

  it('thirty exercises trained today leave the plan, its total and its done count as they were', () => {
    const before = buildPlan(input)
    const trained = done(start, DAY, pool.map((p) => ({ kind: 'trainedRight' as const, id: p.exercise.id, run: 0 })))
    const after = buildPlan({ ...input, progress: trained })
    expect(after).toEqual(before)
    expect(after.done).toBe(0)
  })

  it('and does not finish it: the day is finished only by its own answers', () => {
    const trained = done(start, DAY, pool.map((p) => ({ kind: 'trainedRight' as const, id: p.exercise.id, run: 0 })))
    const plan = buildPlan({ ...input, progress: trained })
    expect(groupStats(plan, trained, DAY).every((g) => g.done === 0)).toBe(true)
  })

  it('what the daily review wrote is still counted when training wrote beside it', () => {
    const plan0 = buildPlan(input)
    const first = plan0.groups.flatMap((g) => g.entries).find((e) => e.kind === 'exercise')
    expect(first).toBeDefined()
    const both = done(done(start, DAY, [{ kind: 'right', id: first?.id ?? '', run: 0 }]), DAY, [{ kind: 'trainedRight', id: 'ex-30', run: 0 }])
    expect(buildPlan({ ...input, progress: both }).done).toBe(1)
  })
})

describe('what training says about a mistake', () => {
  const pool = [{ exercise: exerciseNamed(1), lessonId: 'lesson-1', level: 'A1' as const }]
  const start = answered({ 'ex-01': 'wrong' })

  it('a right answer in training takes it off the list from the next day, like a right answer in the review', () => {
    const trained = done(start, '2030-03-09', [{ kind: 'trainedRight', id: 'ex-01', run: 0 }])
    expect(standingsOf(trained, pool, DAY).get('ex-01')?.mistake).toBe(false)
  })

  it('a wrong answer in training puts a right lesson answer on the list', () => {
    const trained = done(answered({ 'ex-01': 'right' }), '2030-03-09', [{ kind: 'trainedWrong', id: 'ex-01', run: 0 }])
    expect(standingsOf(trained, pool, DAY).get('ex-01')?.mistake).toBe(true)
  })

  it('today`s own training is not read while today`s plan is made, and is read by a list that asks for the day after', () => {
    const trained = done(start, DAY, [{ kind: 'trainedRight', id: 'ex-01', run: 0 }])
    expect(standingsOf(trained, pool, DAY).get('ex-01')?.mistake).toBe(true)
    expect(standingsOf(trained, pool, '2030-03-11').get('ex-01')?.mistake).toBe(false)
  })
})

describe('the cap of a day', () => {
  it('cuts the training markers first and keeps what the daily review wrote', () => {
    const review = Array.from({ length: 42 }, (_, i) => `r0/review-${String(i).padStart(2, '0')}`)
    const wrong = 'w0/review-wrong'
    const training = Array.from({ length: 20 }, (_, i) => `W0/train-${String(i).padStart(2, '0')}`)
    const day = completeReview(completeReview(answered({}), DAY, [...review, wrong], NOON), DAY, training, NOON).daily[DAY] ?? []
    expect(day).toHaveLength(MAX_DAILY_BLOCKS)
    expect(day).toContain(wrong)
    expect(review.every((id) => day.includes(id))).toBe(true)
    expect(day.filter((id) => id.startsWith('W0/'))).toHaveLength(MAX_DAILY_BLOCKS - review.length - 1)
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
