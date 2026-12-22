import { describe, expect, it } from 'vitest'
import { SHARD_COUNT, cardItemOf, shardOf } from '../shard.js'

describe('shardOf', () => {
  it('pins known ids to known buckets, the same on the phone and on the hub', () => {
    // Computed with an independent FNV-1a 32 (offset 0x811c9dc5, prime 0x01000193), the murmur3 mixing steps (h ^= h >> 16, h *= 0x85ebca6b, h ^= h >> 13), then modulo 32.
    const pinned: Readonly<Record<string, number>> = { mangiare: 14, 'bank-geld': 10, greetings: 3, a: 7, 'hello-world': 25, 'yesterday-ate': 27, 'casa-house': 15, 'meeting-people': 5 }
    for (const [id, bucket] of Object.entries(pinned)) expect(shardOf(id)).toBe(bucket)
    expect(SHARD_COUNT).toBe(32)
  })

  it('spreads real-looking ids evenly', () => {
    const counts = new Array<number>(SHARD_COUNT).fill(0)
    for (let i = 0; i < 5600; i += 1) {
      const shard = shardOf(`item-${(i % 997).toString(36)}-${i.toString(36)}`)
      counts[shard] = (counts[shard] ?? 0) + 1
    }
    const mean = 5600 / SHARD_COUNT
    for (const n of counts) {
      expect(n).toBeGreaterThan(mean * 0.7)
      expect(n).toBeLessThan(mean * 1.3)
    }
  })
})

describe('cardItemOf', () => {
  it('is the item of a card, so every facet of an item shares a shard', () => {
    expect(cardItemOf('mangiare:recognise')).toBe('mangiare')
    expect(cardItemOf('bank-geld:plural')).toBe('bank-geld')
    expect(shardOf(cardItemOf('mangiare:gender'))).toBe(shardOf(cardItemOf('mangiare:produce')))
  })

  it('an id with no known facet is its own item', () => {
    expect(cardItemOf('mangiare')).toBe('mangiare')
    expect(cardItemOf('a:b:c')).toBe('a:b:c')
  })
})
