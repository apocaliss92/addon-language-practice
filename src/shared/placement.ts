import { LEVELS, type Level } from './content-schema.js'

export interface PlacementAnswer {
  readonly level: Level
  readonly correct: boolean
}

/** Share of a level's questions that must be right for the level to count as known. */
export const PLACEMENT_PASS_RATE = 0.7

/**
 * Where the learner starts: the first available level they did NOT pass (a level with no answers
 * is not passed), or the top available level when they passed them all. The climb stops at the
 * first failed level, so a lucky guess above it moves nothing. Never a level the content lacks.
 */
export function placeLevel(answers: readonly PlacementAnswer[], available: readonly Level[]): Level {
  const ordered = LEVELS.filter((level) => available.includes(level))
  const top = ordered[ordered.length - 1] ?? 'A1'
  for (const level of ordered) {
    const given = answers.filter((a) => a.level === level)
    const right = given.filter((a) => a.correct).length
    const passed = given.length > 0 && right / given.length >= PLACEMENT_PASS_RATE
    if (!passed) return level
  }
  return top
}

/**
 * The level to ask next, or null when the test is over. It goes up from the lowest level and stops after the first
 * one not passed. The last available level is never asked: passed or not, the learner starts there, so its answers
 * would change nothing. Its questions are asked once a level follows it. `asked` is the levels already asked: one
 * with nothing graded is not passed, and must not come back.
 */
export function nextPlacementLevel(asked: readonly Level[], answers: readonly PlacementAnswer[], available: readonly Level[]): Level | null {
  const reached = placeLevel(answers, available)
  const last = LEVELS.filter((level) => available.includes(level)).at(-1)
  return last === undefined || reached === last || asked.includes(reached) ? null : reached
}
