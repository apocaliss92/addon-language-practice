import { describe, expect, it } from 'vitest'
import type { StoredCard } from '../../../../shared/progress.js'
import { idiomStatusOf, strengthOf } from '../strength.js'

const card = (over: Partial<StoredCard>): StoredCard => ({ due: '2030-03-10T08:00:00.000Z', stability: 0, difficulty: 5, reps: 0, lapses: 0, lastReview: null, state: 'new', ...over })

describe('how well a word is known', () => {
  it('a word with no card, and a card never reviewed, are new', () => {
    expect(strengthOf(undefined)).toBe('new')
    expect(strengthOf(card({}))).toBe('new')
  })
  it('steps up with the days the memory holds', () => {
    expect(strengthOf(card({ state: 'review', reps: 2, stability: 3 }))).toBe('unsure')
    expect(strengthOf(card({ state: 'review', reps: 3, stability: 12 }))).toBe('good')
    expect(strengthOf(card({ state: 'review', reps: 5, stability: 45 }))).toBe('sure')
  })
  it('a card that lapsed is unsure however long it held before', () => {
    expect(strengthOf(card({ state: 'relearning', reps: 6, lapses: 1, stability: 40 }))).toBe('unsure')
  })
  it('the edges belong to the stronger step', () => {
    expect(strengthOf(card({ state: 'review', reps: 2, stability: 7 }))).toBe('good')
    expect(strengthOf(card({ state: 'review', reps: 2, stability: 30 }))).toBe('sure')
  })
})

describe('what an idiom is called', () => {
  it('new, in review, learned', () => {
    expect(idiomStatusOf('new')).toBe('new')
    expect(idiomStatusOf('unsure')).toBe('review')
    expect(idiomStatusOf('good')).toBe('review')
    expect(idiomStatusOf('sure')).toBe('learned')
  })
})
