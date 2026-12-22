import { describe, expect, it } from 'vitest'
import { buildPlan, DUE_LIMIT, PLAN_SIZE, type Plan, type PlanInput } from '../plan.js'
import { reviewWord } from '../../../../shared/progress.js'
import { RATING } from '../../../../shared/fsrs.js'
import { recogniseCard } from '../../../../shared/id-maps.js'
import { ALL, DAY, NOON, ZONE, answered, cardIdsOf, done, exerciseNamed, extraExercise, poolOfSize, reading, withCards } from './world.js'

const words = Array.from({ length: 14 }, (_, i) => `w${String(i).padStart(2, '0')}`)
const yesterday = (i: number): Date => new Date(Date.parse('2030-03-09T08:00:00Z') - i * 3_600_000)

function input(overrides: Partial<PlanInput> & Pick<PlanInput, 'progress'>): PlanInput {
  return { pool: poolOfSize(60), cardIds: cardIdsOf(words), day: DAY, zone: ZONE, minutes: 10, activities: ALL, ...overrides }
}

const idsOf = (plan: Plan, group: 'due' | 'mistakes' | 'rest'): readonly string[] => plan.groups.find((g) => g.id === group)?.entries.map((e) => e.id) ?? []
const everyone = (plan: Plan): readonly string[] => plan.groups.flatMap((g) => g.entries.map((e) => e.id))

/** 14 due cards, 20 wrong exercises, 40 right ones. */
function crowded() {
  const outcomes = Object.fromEntries(poolOfSize(60).map((p, i) => [p.exercise.id, i < 20 ? ('wrong' as const) : ('right' as const)]))
  return withCards(answered(outcomes), words, yesterday)
}

describe('the size and the mix of the plan', () => {
  it('has the three groups at the real sizes: ten due, a half of the rest as mistakes, the remainder to keep fresh', () => {
    const plan = buildPlan(input({ progress: crowded() }))
    expect(idsOf(plan, 'due')).toHaveLength(DUE_LIMIT)
    expect(idsOf(plan, 'mistakes')).toHaveLength(9)
    expect(idsOf(plan, 'rest')).toHaveLength(PLAN_SIZE[10] - DUE_LIMIT - 9)
    expect(plan.total).toBe(PLAN_SIZE[10])
  })

  it.each([[5, 14], [10, 28], [15, 42]] as const)('is %i minutes: %i entries, never more than ten due', (minutes, size) => {
    const plan = buildPlan(input({ progress: crowded(), minutes }))
    expect(plan.total).toBe(size)
    expect(idsOf(plan, 'due').length).toBeLessThanOrEqual(DUE_LIMIT)
  })

  it('takes the most overdue cards first', () => {
    const plan = buildPlan(input({ progress: crowded() }))
    // yesterday(i) is earlier for a larger i: the last words are the most overdue
    expect(idsOf(plan, 'due')[0]).toBe(recogniseCard('w13'))
    expect(idsOf(plan, 'due')).not.toContain(recogniseCard('w00'))
  })

  it('is never padded with repeats: little content gives a short plan with the real number', () => {
    const progress = answered({ 'ex-01': 'wrong', 'ex-02': 'right', 'ex-03': 'right' })
    const plan = buildPlan(input({ progress, pool: poolOfSize(3), cardIds: new Set() }))
    expect(plan.total).toBe(3)
    expect(new Set(everyone(plan)).size).toBe(3)
  })

  it('asks only what the learner has seen', () => {
    const progress = answered({ 'ex-01': 'right' })
    expect(everyone(buildPlan(input({ progress, pool: poolOfSize(30), cardIds: new Set() })))).toEqual(['ex-01'])
  })

  it('leaves out an activity that is off, and reading before A2', () => {
    const pool = [extraExercise(reading('rd-a1', 'Text', [{ prompt: 'q', options: ['a', 'b'], answer: 0 }]), 'A1'), extraExercise(reading('rd-a2', 'Text', [{ prompt: 'q', options: ['a', 'b'], answer: 0 }]), 'A2'), extraExercise(exerciseNamed(1))]
    const progress = answered({ 'rd-a1': 'right', 'rd-a2': 'right', 'ex-01': 'right' })
    expect(everyone(buildPlan(input({ progress, pool, cardIds: new Set() }))).toSorted()).toEqual(['ex-01', 'rd-a2'])
    expect(everyone(buildPlan(input({ progress, pool, cardIds: new Set(), activities: ['writing'] })))).toEqual(['ex-01'])
  })

  it('has no due cards when the cards activity is off', () => {
    expect(idsOf(buildPlan(input({ progress: crowded(), activities: ['writing'] })), 'due')).toEqual([])
  })
})

describe('the same plan everywhere, and stable while it is answered', () => {
  it('is the same for the same progress, pair, day and settings', () => {
    const a = buildPlan(input({ progress: crowded() }))
    const b = buildPlan(input({ progress: crowded() }))
    expect(b).toEqual(a)
  })

  it('differs on another day', () => {
    const a = buildPlan(input({ progress: crowded(), day: DAY }))
    const b = buildPlan(input({ progress: crowded(), day: '2030-03-11' }))
    expect(idsOf(b, 'rest')).not.toEqual(idsOf(a, 'rest'))
  })

  it('keeps its size and its members when cards and exercises are answered, though a card is no longer due', () => {
    const start = crowded()
    const before = buildPlan(input({ progress: start }))
    // answer the first three cards (their due date moves to the future), and four exercises
    let progress = start
    for (const entry of before.groups[0]?.entries.slice(0, 3) ?? []) {
      progress = reviewWord(progress, entry.id, RATING.good, NOON, ZONE)
      progress = done(progress, DAY, [{ kind: 'card', id: entry.id }])
    }
    const exercises = [...(before.groups[1]?.entries.slice(0, 2) ?? []), ...(before.groups[2]?.entries.slice(0, 2) ?? [])]
    progress = done(progress, DAY, exercises.map((e, i) => ({ kind: i % 2 === 0 ? ('right' as const) : ('wrong' as const), id: e.id })))
    const after = buildPlan(input({ progress }))
    expect(after.total).toBe(before.total)
    expect(everyone(after).toSorted()).toEqual(everyone(before).toSorted())
    expect(after.done).toBe(7)
    expect(after.groups.map((g) => g.entries.length)).toEqual(before.groups.map((g) => g.entries.length))
  })

  it('is the same on a second phone that did half of it', () => {
    const start = crowded()
    const before = buildPlan(input({ progress: start }))
    const half = done(start, DAY, (before.groups[2]?.entries ?? []).slice(0, 3).map((e) => ({ kind: 'right' as const, id: e.id })))
    expect(everyone(buildPlan(input({ progress: half }))).toSorted()).toEqual(everyone(before).toSorted())
  })

  it('a card rated No is done at once and does not come back as a new due card', () => {
    const start = crowded()
    const first = buildPlan(input({ progress: start })).groups[0]?.entries[0]
    expect(first).toBeDefined()
    const id = first?.id ?? ''
    let progress = reviewWord(start, id, RATING.again, NOON, ZONE)
    progress = done(progress, DAY, [{ kind: 'card', id }])
    const after = buildPlan(input({ progress }))
    expect(idsOf(after, 'due').filter((x) => x === id)).toHaveLength(1)
    expect(after.groups[0]?.entries.find((e) => e.id === id)?.done).toBe(true)
    expect(idsOf(after, 'due')).toHaveLength(DUE_LIMIT)
  })
})

describe('idioms', () => {
  const idiom = (n: number) => extraExercise({ ...exerciseNamed(n), id: `id-${n}`, type: 'idiom-meaning', idiom: 'x', options: ['a', 'b'], answer: 0, items: [`idm${n}`] })
  const pool = [idiom(1), idiom(2)]

  it('does not come back within thirty days unless one of its cards is due', () => {
    const base = answered({ 'id-1': 'right', 'id-2': 'right' })
    const asked = done(base, '2030-03-01', [{ kind: 'right', id: 'id-1' }])
    const plan = buildPlan(input({ progress: asked, pool, cardIds: new Set(), activities: ['idioms'] }))
    expect(everyone(plan)).toEqual(['id-2'])
    const dueAgain = withCards(asked, ['idm1'], yesterday)
    expect(everyone(buildPlan(input({ progress: dueAgain, pool, cardIds: new Set(), activities: ['idioms'] }))).toSorted()).toEqual(['id-1', 'id-2'])
  })

  it('is asked again after thirty days', () => {
    const asked = done(answered({ 'id-1': 'right' }), '2030-01-20', [{ kind: 'right', id: 'id-1' }])
    expect(everyone(buildPlan(input({ progress: asked, pool, cardIds: new Set(), activities: ['idioms'] })))).toEqual(['id-1'])
  })
})
