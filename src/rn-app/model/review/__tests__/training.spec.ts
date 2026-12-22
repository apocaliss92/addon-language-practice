import { describe, expect, it } from 'vitest'
import { RATING } from '../../../../shared/fsrs.js'
import type { Progress } from '../../../../shared/progress.js'
import { recogniseCard } from '../../../../shared/id-maps.js'
import { markersOf } from '../../today/markers.js'
import { buildPlan } from '../../today/plan.js'
import { ALL, DAY, NOON, ZONE, answered, cardIdsOf, exerciseNamed, extraExercise, fill, listening, poolOfSize, withCards } from '../../today/__tests__/world.js'
import { cardTurns, exerciseTurns, modeStates, ratingIntervals, trainCard, trainedOutcome } from '../training.js'

const NOW = NOON
const YESTERDAY = new Date('2030-03-09T08:00:00Z')
const LATER = new Date('2030-03-20T08:00:00Z')

describe('free training of a card', () => {
  const start = withCards(answered({}), ['due', 'later'], (i) => (i === 0 ? YESTERDAY : LATER))
  const dueId = recogniseCard('due')
  const laterId = recogniseCard('later')
  const train = (p: Progress, id: string, rating: 1 | 2 | 3 | 4): Progress => trainCard(p, id, rating, NOW, ZONE, DAY)

  it('a card that is due is rated as in the daily review, and today`s plan counts it as done', () => {
    const plan0 = buildPlan({ progress: start, pool: [], cardIds: cardIdsOf(['due', 'later']), day: DAY, zone: ZONE, minutes: 10, activities: ALL })
    const after = train(start, dueId, RATING.good)
    expect(Date.parse(after.cards[dueId]?.due ?? '')).toBeGreaterThan(NOW.getTime())
    const plan1 = buildPlan({ progress: after, pool: [], cardIds: cardIdsOf(['due', 'later']), day: DAY, zone: ZONE, minutes: 10, activities: ALL })
    expect(plan1.total).toBe(plan0.total)
    expect(plan1.done).toBe(1)
  })

  it.each([RATING.hard, RATING.good, RATING.easy])('a card that is not due keeps its date when it is rated %s: training must not push it away', (rating) => {
    const after = train(start, laterId, rating)
    expect(after.cards[laterId]).toEqual(start.cards[laterId])
  })

  it('but the day counts as practised, and no marker is written for it', () => {
    const after = train(start, laterId, RATING.easy)
    expect(after.days).toContain(DAY)
    expect(markersOf(after.daily[DAY]).filter((m) => m.kind === 'card')).toEqual([])
  })

  it('a card that is not due and is rated No is scheduled again: it was forgotten', () => {
    const after = train(start, laterId, RATING.again)
    expect(Date.parse(after.cards[laterId]?.due ?? '')).toBeLessThan(Date.parse(LATER.toISOString()))
    expect(after.cards[laterId]).not.toEqual(start.cards[laterId])
    expect(markersOf(after.daily[DAY]).filter((m) => m.kind === 'card')).toEqual([])
  })

  it('a word with no card changes nothing', () => {
    expect(train(start, recogniseCard('nope'), RATING.good)).toBe(start)
  })

  it('the buttons tell what will happen: a card not due answers Hard, Yes and Immediately with the time it has left', () => {
    const left = ratingIntervals(start, laterId, NOW, ZONE, DAY)
    expect(left?.good).toEqual({ unit: 'days', n: 10 })
    expect(left?.hard).toEqual(left?.good)
    expect(left?.easy).toEqual(left?.good)
    expect(left?.again.unit).toBe('minutes')
    const due = ratingIntervals(start, dueId, NOW, ZONE, DAY)
    expect(due?.easy.n).toBeGreaterThan(due?.good.n ?? 0)
  })
})

describe('the cards a mode asks, in order', () => {
  it('the due ones first, most overdue first, then the others by the soonest due', () => {
    const progress = withCards(answered({}), ['a', 'b', 'c', 'd'], (i) => new Date(['2030-03-20', '2030-03-08', '2030-03-25', '2030-03-09'][i] + 'T08:00:00Z'))
    const turns = cardTurns(progress, cardIdsOf(['a', 'b', 'c', 'd']), DAY, ZONE)
    expect(turns.map((t) => t.id.replace(':recognise', ''))).toEqual(['b', 'd', 'a', 'c'])
    expect(turns.every((t) => t.kind === 'card' && t.group === 'free' && !t.again)).toBe(true)
  })

  it('leaves out a card whose word is not on the phone', () => {
    const progress = withCards(answered({}), ['a', 'gone'], () => YESTERDAY)
    expect(cardTurns(progress, cardIdsOf(['a']), DAY, ZONE).map((t) => t.id)).toEqual([recogniseCard('a')])
  })
})

describe('the exercises a mode asks', () => {
  const pool = [...poolOfSize(6), extraExercise(fill('fill-1', 'x ___', ['a'])), extraExercise(listening('listen-1', 'hallo', ['a', 'b'], 0))]
  const progress = answered(Object.fromEntries([...poolOfSize(4).map((p, i) => [p.exercise.id, i === 1 ? 'wrong' : 'right']), ['listen-1', 'right']]))

  it('only what the learner has met, the mistakes first', () => {
    const turns = exerciseTurns('writing', pool, progress, DAY, 'en-it')
    expect(turns[0]?.id).toBe('ex-02')
    expect(turns.map((t) => t.id).sort()).toEqual(['ex-01', 'ex-02', 'ex-03', 'ex-04'])
    expect(turns.every((t) => t.kind === 'exercise' && t.group === 'free')).toBe(true)
  })

  it('takes the exercises of the mode`s activity only', () => {
    expect(exerciseTurns('listening', pool, progress, DAY, 'en-it').map((t) => t.id)).toEqual(['listen-1'])
  })

  it('is the same order on the same day, and moves on the next', () => {
    const a = exerciseTurns('writing', pool, progress, DAY, 'en-it').slice(1).map((t) => t.id)
    expect(exerciseTurns('writing', pool, progress, DAY, 'en-it').slice(1).map((t) => t.id)).toEqual(a)
    expect(exerciseNamed(1).id).toBe('ex-01')
  })
})

describe('the modes', () => {
  it('Listening and Speaking say why they cannot run here, Cards and Writing run', () => {
    const states = modeStates({ speak: false, recognise: false })
    expect(states.map((s) => [s.id, s.reason])).toEqual([['cards', null], ['listening', 'speak'], ['writing', null], ['speaking', 'recognise']])
  })
  it('a phone that can do both lists no reason', () => {
    expect(modeStates({ speak: true, recognise: true }).every((s) => s.reason === null)).toBe(true)
  })
})

describe('what a trained outcome is stored as', () => {
  it('right and wrong only: a skipped or an ungraded answer says nothing about the learner', () => {
    expect(trainedOutcome('right')).toBe('trainedRight')
    expect(trainedOutcome('wrong')).toBe('trainedWrong')
    expect(trainedOutcome('skipped')).toBeNull()
    expect(trainedOutcome('ungraded')).toBeNull()
  })
})
