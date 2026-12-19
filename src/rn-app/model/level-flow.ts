import { LEVELS, type ContentModule, type Level, type Word } from '../../shared/content-schema.js'
import { unitDone, type Progress } from '../../shared/progress.js'

/**
 * The level after the latest progress: the learner moves up to the next downloaded level once every unit
 * of the current level is done (each lesson at the pass score). Never a level whose module is not on the
 * device, and never down.
 */
export function levelAfterProgress(progress: Progress, modules: readonly ContentModule[], current: Level): Level {
  const here = modules.filter((m) => m.level === current)
  if (here.length === 0) return current
  if (!here.every((m) => m.units.every((unit) => unitDone(unit, progress)))) return current
  const next = LEVELS.slice(LEVELS.indexOf(current) + 1).find((level) => modules.some((m) => m.level === level))
  return next ?? current
}

/** Every word of the downloaded modules by id: what a review card shows. */
export function wordIndex(modules: readonly ContentModule[]): ReadonlyMap<string, Word> {
  const words = new Map<string, Word>()
  for (const m of modules) {
    for (const unit of m.units) {
      for (const lesson of unit.lessons) {
        for (const word of lesson.words) words.set(word.id, word)
      }
    }
  }
  return words
}
