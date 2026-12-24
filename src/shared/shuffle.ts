/** Orders fixed by a text: the same seed gives the same order, on the phone and on the hub. */

/** A small string hash (FNV-1a): the seed of a shuffle, and a stable number for a text. */
export function seedOf(text: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

function randomFrom(seed: number): () => number {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** A permutation of `0..length-1` fixed by the seed: the same seed gives the same order. */
export function shuffledOrder(length: number, seed: string): readonly number[] {
  const order = Array.from({ length }, (_, i) => i)
  const random = randomFrom(seedOf(seed))
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1))
    const held = order[i] ?? 0
    order[i] = order[j] ?? 0
    order[j] = held
  }
  return order
}
