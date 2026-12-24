import type { Exercise } from '../../shared/content-schema.js'
import { shuffledOrder } from '../../shared/shuffle.js'
import { optionsOf } from './grade.js'

/**
 * The order the options of a choice are SHOWN in: indices into `options`, a permutation fixed by the
 * seed (same seed, same order; a new attempt is a new seed). The content keeps the right answer at
 * whatever index its author wrote; the learner never sees it fixed.
 */
export function choiceOrder(exercise: Exercise, seed: string): readonly number[] {
  const options = optionsOf(exercise)
  return options === null ? [] : shuffledOrder(options.length, `${exercise.id}:${seed}`)
}
