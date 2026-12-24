import { describe, expect, it } from 'vitest'
import { recordReviewMinutes } from '../../../../shared/progress.js'
import { markerText, markersOf, parseMarker } from '../../../../shared/markers.js'
import { activityOf, activityStates, toggled, usableActivities } from '../activities.js'
import { intervalOf, intervalsOf } from '../intervals.js'
import { effectiveLength, parseLength, serialiseLength } from '../length.js'
import { buildPlan } from '../plan.js'
import { daySummary, groupStats } from '../stats.js'
import { RATING } from '../../../../shared/fsrs.js'
import { recogniseCard } from '../../../../shared/id-maps.js'
import type { VoiceStatus } from '../../voice/status.js'
import { choice, dictation, listening, pronunciation } from '../../__tests__/make.js'
import { ALL, DAY, NOON, ZONE, answered, cardIdsOf, done, poolOfSize, withCards } from './world.js'

const NONE: VoiceStatus = { speak: 'unsupported', listen: 'unsupported' }
const ABLE: VoiceStatus = { speak: 'ready', listen: 'ready' }

describe('the markers kept in daily', () => {
  it('round-trip, and an entry too long to store is not stored', () => {
    expect(parseMarker(markerText({ kind: 'wrong', id: 'ex-1', run: 3 }) ?? '')).toEqual({ kind: 'wrong', id: 'ex-1', run: 3 })
    expect(parseMarker(markerText({ kind: 'card', id: 'w:recognise', run: 0 }) ?? '')).toEqual({ kind: 'card', id: 'w:recognise', run: 0 })
    expect(markerText({ kind: 'right', id: 'x'.repeat(120), run: 0 })).toBeNull()
  })

  it('leaves out an id that is not a marker', () => {
    expect(markersOf(['block-1', 'r0/ex-1', 'r/ex', 'q1/ex', 'c0/w'])).toEqual([{ kind: 'right', id: 'ex-1', run: 0 }])
  })
})

describe('the numbers of the done screen come from the markers', () => {
  it('counts what was done, and how many mistakes were right of those answered', () => {
    const outcomes = Object.fromEntries(poolOfSize(30).map((p, i) => [p.exercise.id, i < 12 ? ('wrong' as const) : ('right' as const)]))
    const start = withCards(answered(outcomes), ['a', 'b'], () => new Date('2030-03-09T08:00:00Z'))
    const input = { progress: start, pool: poolOfSize(30), cardIds: cardIdsOf(['a', 'b']), day: DAY, zone: ZONE, minutes: 10 as const, activities: ALL }
    const plan = buildPlan(input)
    const mistakes = plan.groups[1]?.entries ?? []
    let progress = done(start, DAY, [{ kind: 'card', id: recogniseCard('a') }])
    progress = done(progress, DAY, mistakes.map((e, i) => ({ kind: i < 7 ? ('right' as const) : ('wrong' as const), id: e.id })))
    progress = recordReviewMinutes(progress, DAY, 'phone', 11, NOON)
    const after = buildPlan({ ...input, progress })
    const stats = groupStats(after, progress, DAY)
    expect(stats[0]).toMatchObject({ id: 'due', done: 1, total: 2 })
    expect(stats[1]).toMatchObject({ id: 'mistakes', done: mistakes.length, right: 7, graded: mistakes.length })
    expect(daySummary(after, progress, DAY)).toMatchObject({ finished: false, minutes: 11 })
  })

  it('is finished when every entry is done', () => {
    const start = answered({ 'ex-01': 'right', 'ex-02': 'right' })
    const input = { progress: start, pool: poolOfSize(2), cardIds: new Set<string>(), day: DAY, zone: ZONE, minutes: 5 as const, activities: ALL }
    const progress = done(start, DAY, [{ kind: 'right', id: 'ex-01', run: 0 }, { kind: 'right', id: 'ex-02', run: 0 }])
    expect(daySummary(buildPlan({ ...input, progress }), progress, DAY)).toMatchObject({ finished: true, total: 2 })
    expect(daySummary(buildPlan({ ...input, pool: [] }), start, DAY).finished).toBe(false)
  })
})

describe('activities', () => {
  it('names the activity of each exercise, and the reason an unavailable one cannot run here', () => {
    expect(activityOf(listening('l', 's', ['a', 'b'], 0))).toBe('listening')
    expect(activityOf(dictation('d', 's', ['a']))).toBe('listening')
    expect(activityOf(pronunciation('p', 'x', 'y'))).toBe('speaking')
    expect(activityOf(choice('c', 'q', ['a', 'b'], 0))).toBe('writing')
    expect(activityStates(NONE).filter((s) => s.reason !== null)).toEqual([{ id: 'listening', reason: 'voice-unsupported' }, { id: 'speaking', reason: 'not-recognised' }])
    expect(activityStates(ABLE).every((s) => s.reason === null)).toBe(true)
  })

  it('plans only what is on and available', () => {
    expect(usableActivities(['cards', 'listening', 'speaking'], NONE)).toEqual(['cards'])
  })

  it('keeps at least one on, in the fixed order', () => {
    expect(toggled(['cards'], 'cards')).toBeNull()
    expect(toggled(['cards', 'writing'], 'cards')).toEqual(['writing'])
    expect(toggled(['writing'], 'cards')).toEqual(['cards', 'writing'])
  })
})

describe('the next intervals are the scheduler`s', () => {
  it('differ by answer and are not a fixed text', () => {
    const progress = withCards(answered({}), ['a'], () => new Date('2030-03-09T08:00:00Z'))
    const id = recogniseCard('a')
    const first = intervalsOf(progress, id, NOON)
    expect(first).not.toBeNull()
    expect(first?.again.unit).toBe('minutes')
    expect(first?.easy.n).toBeGreaterThan(first?.good.n ?? 0)
    expect(intervalsOf(progress, 'missing', NOON)).toBeNull()
    // a card that has been rated good before schedules further out than a new one
    const rated = { ...progress, cards: { ...progress.cards, [id]: { ...(progress.cards[id] ?? { due: '', stability: 0, difficulty: 0, reps: 0, lapses: 0, lastReview: null, state: 'new' as const }), stability: 30, reps: 4, lastReview: '2030-03-01T10:00:00.000Z', state: 'review' as const, difficulty: 5 } } }
    expect(intervalsOf(rated, id, NOON)?.good).not.toEqual(first?.good)
    expect(RATING.good).toBe(3)
  })

  it('names minutes, hours, days and months', () => {
    expect(intervalOf(10 * 60_000)).toEqual({ unit: 'minutes', n: 10 })
    expect(intervalOf(3 * 3_600_000)).toEqual({ unit: 'hours', n: 3 })
    expect(intervalOf(3 * 86_400_000)).toEqual({ unit: 'days', n: 3 })
    expect(intervalOf(90 * 86_400_000)).toEqual({ unit: 'months', n: 3 })
  })
})

describe('the length for today', () => {
  it('holds for the day it was chosen on only', () => {
    const stored = parseLength(serialiseLength({ day: DAY, minutes: 5 }))
    expect(effectiveLength(10, stored, DAY)).toEqual({ minutes: 5, onlyToday: true })
    expect(effectiveLength(10, stored, '2030-03-11')).toEqual({ minutes: 10, onlyToday: false })
    expect(effectiveLength(5, stored, DAY)).toEqual({ minutes: 5, onlyToday: false })
  })

  it('reads nothing from what is not a length', () => {
    expect(parseLength(null)).toBeNull()
    expect(parseLength('{')).toBeNull()
    expect(parseLength(JSON.stringify({ day: DAY, minutes: 7 }))).toBeNull()
  })
})
