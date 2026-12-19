import { describe, expect, it } from 'vitest'
import {
  DEFAULT_WEIGHTS,
  RATING,
  forgettingCurve,
  intervalDays,
  newCard,
  reviewCard,
  dueCards,
} from '../fsrs.js'

const T0 = new Date('2026-01-01T10:00:00.000Z')
const days = (n: number): Date => new Date(T0.getTime() + n * 86_400_000)

describe('fsrs forgetting curve', () => {
  it('is 1 at time zero and falls with elapsed time', () => {
    expect(forgettingCurve(0, 5)).toBeCloseTo(1, 10)
    expect(forgettingCurve(10, 5)).toBeLessThan(forgettingCurve(2, 5))
  })

  it('is 0.9 after exactly the stability, by construction', () => {
    expect(forgettingCurve(7, 7)).toBeCloseTo(0.9, 6)
  })

  it('intervalDays inverts it: the interval for 90% retention equals the stability', () => {
    expect(intervalDays(7, 0.9)).toBeCloseTo(7, 6)
    expect(intervalDays(7, 0.8)).toBeGreaterThan(7)
  })
})

describe('fsrs first review', () => {
  it('starts a new card with the initial stability of the rating', () => {
    const c = reviewCard(newCard(T0), RATING.good, T0)
    expect(c.stability).toBeCloseTo(DEFAULT_WEIGHTS[2] ?? 0, 6)
    expect(c.reps).toBe(1)
    expect(c.lapses).toBe(0)
    expect(c.state).toBe('review')
  })

  it('a better first rating gives a longer interval', () => {
    const due = (r: 1 | 2 | 3 | 4): number => reviewCard(newCard(T0), r, T0).due.getTime()
    expect(due(RATING.hard)).toBeLessThan(due(RATING.good))
    expect(due(RATING.good)).toBeLessThan(due(RATING.easy))
  })

  it('Again brings the card back within the session, not days later', () => {
    const c = reviewCard(newCard(T0), RATING.again, T0)
    expect(c.due.getTime() - T0.getTime()).toBeLessThan(86_400_000)
    expect(c.state).toBe('relearning')
  })

  it('difficulty rises on Again and falls on Easy, within 1..10', () => {
    const again = reviewCard(newCard(T0), RATING.again, T0).difficulty
    const easy = reviewCard(newCard(T0), RATING.easy, T0).difficulty
    expect(again).toBeGreaterThan(easy)
    expect(again).toBeLessThanOrEqual(10)
    expect(easy).toBeGreaterThanOrEqual(1)
  })
})

describe('fsrs later reviews', () => {
  it('remembering after the due date grows the stability', () => {
    const first = reviewCard(newCard(T0), RATING.good, T0)
    const at = first.due
    const second = reviewCard(first, RATING.good, at)
    expect(second.stability).toBeGreaterThan(first.stability)
    expect(second.due.getTime()).toBeGreaterThan(first.due.getTime() - T0.getTime() + at.getTime() - 1)
  })

  it('forgetting (Again) shrinks the stability and counts a lapse', () => {
    const first = reviewCard(newCard(T0), RATING.good, T0)
    const later = reviewCard(first, RATING.good, first.due)
    const lapsed = reviewCard(later, RATING.again, later.due)
    expect(lapsed.stability).toBeLessThan(later.stability)
    expect(lapsed.lapses).toBe(1)
  })

  it('Hard grows less than Good, Good less than Easy', () => {
    const first = reviewCard(newCard(T0), RATING.good, T0)
    const s = (r: 2 | 3 | 4): number => reviewCard(first, r, first.due).stability
    expect(s(RATING.hard)).toBeLessThan(s(RATING.good))
    expect(s(RATING.good)).toBeLessThan(s(RATING.easy))
  })

  it('does not mutate the card it was given', () => {
    const first = reviewCard(newCard(T0), RATING.good, T0)
    const snapshot = JSON.stringify(first)
    reviewCard(first, RATING.easy, first.due)
    expect(JSON.stringify(first)).toBe(snapshot)
  })

  it('the interval is at least one day after a pass', () => {
    const c = reviewCard(newCard(T0), RATING.hard, T0)
    expect(c.due.getTime() - T0.getTime()).toBeGreaterThanOrEqual(86_400_000)
  })
})

describe('dueCards', () => {
  it('lists new cards and those whose due date has passed, oldest first', () => {
    const a = { ...reviewCard(newCard(T0), RATING.good, T0), id: 'a' }
    const b = { ...newCard(days(0)), id: 'b' }
    const c = { ...reviewCard(newCard(T0), RATING.easy, T0), id: 'c' }
    const due = dueCards([a, b, c], days(1.5))
    expect(due.map((x) => x.id)).toContain('b')
    expect(due.map((x) => x.id)).not.toContain('c')
  })
})
