import type { Exercise } from '../../shared/content-schema.js'
import { optionsOf } from './grade.js'

/** A small string hash (FNV-1a) to seed the shuffle. */
function seedOf(text: string): number {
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

/**
 * The order the options of a choice are SHOWN in: indices into `options`, a permutation fixed by the
 * seed (same seed, same order; a new attempt is a new seed). The content keeps the right answer at
 * whatever index its author wrote; the learner never sees it fixed.
 */
export function choiceOrder(exercise: Exercise, seed: string): readonly number[] {
  const options = optionsOf(exercise)
  return options === null ? [] : shuffledOrder(options.length, `${exercise.id}:${seed}`)
}
