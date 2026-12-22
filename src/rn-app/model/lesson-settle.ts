import type { Lesson, LevelContent } from '../../shared/content-schema.js'
import { addWords, lessonFinished, markExercise, setLevel, type Progress } from '../../shared/progress.js'
import { DEVICE_CAPABILITIES, type DeviceCapabilities } from '../capabilities.js'
import { askableIds, shownIds } from './lesson-ids.js'
import { levelAfterProgress } from './level-flow.js'
import { cardsMetIn } from './review-words.js'
import type { Settled } from './session.js'

/**
 * One exercise of a lesson settled: the outcome of its first attempt is stored, an exercise actually done
 * brings its words to the review (a skip feeds nothing), and the level follows the progress. The level rule runs
 * HERE, on every settled exercise, not only when the player reports the end: a learner who answers the last
 * exercise and leaves before Continue has finished the lesson all the same.
 */
export function settleInLesson(progress: Progress, levels: readonly LevelContent[], lesson: Lesson, settled: Settled, now: Date, zone: string, caps: DeviceCapabilities = DEVICE_CAPABILITIES): Progress {
  const marked = markExercise(progress, lesson.id, settled.exercise.id, settled.outcome, now, zone, shownIds(lesson.exercises, caps), settled.shown ?? null)
  const next = settled.outcome === 'skipped' ? marked : addWords(marked, cardsMetIn(settled.exercise), now)
  const current = next.level ?? 'A1'
  const level = levelAfterProgress(next, levels, current, caps)
  // The first finished lesson of a learner without a level settles it, as it always did.
  const finished = lessonFinished(next, lesson.id, askableIds(next.completed[lesson.id], lesson.exercises, caps))
  return level !== current || (finished && next.level === null) ? setLevel(next, level, now) : next
}
