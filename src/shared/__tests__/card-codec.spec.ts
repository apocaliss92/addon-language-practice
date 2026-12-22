import { describe, expect, it } from 'vitest'
import { decodeCardShard, encodeCardShard } from '../card-codec.js'
import { canonicalCard, StoredCardSchema, type StoredCard } from '../progress.js'

const card = (over: Partial<StoredCard> = {}): StoredCard => ({
  due: '2026-03-12T08:30:00.000Z',
  stability: 12.34,
  difficulty: 5.67,
  reps: 4,
  lapses: 1,
  lastReview: '2026-03-02T08:30:00.000Z',
  state: 'review',
  ...over,
})

describe('canonicalCard', () => {
  it('keeps the time of day to the minute and two decimals, and is idempotent', () => {
    const rough = canonicalCard({ ...card(), due: '2026-03-12T08:30:29.999Z', stability: 12.3456, difficulty: 5.6789, lastReview: '2026-03-02T08:29:31.000Z' })
    expect(rough).toEqual(card({ stability: 12.35, difficulty: 5.68 }))
    expect(canonicalCard(rough)).toEqual(rough)
  })

  it('every card parsed from outside is canonical', () => {
    expect(StoredCardSchema.parse({ ...card(), due: '2026-03-12T08:30:40.000Z' }).due).toBe('2026-03-12T08:31:00.000Z')
  })

  it('refuses a due that is not a date', () => {
    expect(StoredCardSchema.safeParse({ ...card(), due: 'tomorrow' }).success).toBe(false)
  })
})

describe('the compact card shard', () => {
  const cards: Record<string, StoredCard> = {
    'mangiare:recognise': card(),
    'mangiare:produce': card({ state: 'relearning', lapses: 3 }),
    'casa:gender': card({ lastReview: null, state: 'new', reps: 0, lapses: 0, stability: 0, difficulty: 0 }),
    'odd-card-id': card({ due: '2026-03-12T08:31:00.000Z' }),
  }

  it('round-trips exactly, including a card with no review, and keeps the facets of an item together', () => {
    const text = encodeCardShard(cards)
    const back = decodeCardShard(text)
    expect(back.dropped).toBe(0)
    expect(back.cards).toEqual(cards)
    expect(Object.keys(JSON.parse(text))).toHaveLength(3)
  })

  it('writes a short tuple, with no field names', () => {
    const text = encodeCardShard({ 'mangiare:recognise': card() })
    expect(text).not.toMatch(/stability|difficulty|lastReview|due/)
    expect(text.length).toBeLessThan(60)
  })

  it('drops an entry that is not a tuple of numbers and says how many', () => {
    const text = JSON.stringify({ a: [[0, 1, 2, 3, 4, 5, null, 1], 'x'], b: 7 })
    const back = decodeCardShard(text)
    expect(Object.keys(back.cards)).toEqual(['a:recognise'])
    expect(back.dropped).toBe(2)
  })

  it('a value that is not JSON is dropped whole', () => {
    expect(decodeCardShard('{nope')).toEqual({ cards: {}, dropped: 1 })
  })
})
