import type { Exercise, Lesson } from '../../shared/content-schema.js'
import type { LessonRecord, LessonShape, Progress } from '../../shared/progress.js'
import type { DeviceCapabilities } from '../capabilities.js'
import { groupOf } from './session.js'
import { isShown } from './shown.js'

/**
 * The exercise ids a lesson is counted over on this device: the ones it shows. A hidden exercise has no stored
 * outcome, so every count (complete, percent, resume) ignores it. A run that was finished while they were hidden
 * stays finished when the device can later do them: the record says how many exercises it was written over
 * (`size`), and a record that has an outcome for every other exercise and reached that size is complete.
 */
export function askableIds(record: LessonRecord | undefined, exercises: readonly Exercise[], caps: DeviceCapabilities): readonly string[] {
  const shown = exercises.filter((e) => isShown(e, caps))
  if (record === undefined || record.size === undefined) return shown.map((e) => e.id)
  const missing = shown.filter((e) => record.outcomes[e.id] === undefined)
  const answered = exercises.length - missing.length
  const finishedWithoutThem = missing.length > 0 && missing.every((e) => groupOf(e) !== null) && record.size < exercises.length && answered >= record.size
  return (finishedWithoutThem ? shown.filter((e) => record.outcomes[e.id] !== undefined) : shown).map((e) => e.id)
}

/** The ids this device can ask: what a run is written over (the record's `size`). */
export function shownIds(exercises: readonly Exercise[], caps: DeviceCapabilities): readonly string[] {
  return exercises.filter((e) => isShown(e, caps)).map((e) => e.id)
}

/** A lesson as the progress counts see it on this device: only the exercises counted here. A lesson with none (all spoken) has nothing to do here: callers leave it out of the unit check. */
export function countedShape(progress: Progress, lesson: Lesson, caps: DeviceCapabilities): LessonShape {
  return { id: lesson.id, exercises: askableIds(progress.completed[lesson.id], lesson.exercises, caps).map((id) => ({ id })) }
}
