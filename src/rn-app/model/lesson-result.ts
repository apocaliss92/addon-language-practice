import type { Lesson } from '../../shared/content-schema.js'
import type { Progress } from '../../shared/progress.js'
import type { Exercise } from '../../shared/content-schema.js'
import type { DeviceCapabilities } from '../capabilities.js'
import { isShown } from './shown.js'

export interface LessonResult {
  /** How many exercises this device shows in the lesson: 0 for a lesson of only spoken ones. */
  readonly total: number
  readonly right: number
  readonly wrong: number
  /** Skipped by the learner. An exercise that was never shown is not a skip, and a skip is never a wrong answer. */
  readonly skipped: number
  /** The exercises whose first attempt was wrong, in lesson order. */
  readonly review: readonly Exercise[]
}

/** The outcome of the lesson's current run, counted over the whole lesson (so a lesson done in two sittings is one result). */
export function lessonResult(progress: Progress, lesson: Lesson, caps: DeviceCapabilities): LessonResult {
  const outcomes = progress.completed[lesson.id]?.outcomes ?? {}
  const shown = lesson.exercises.filter((e) => isShown(e, caps))
  const review = shown.filter((e) => outcomes[e.id] === 'wrong')
  return {
    total: shown.length,
    right: shown.filter((e) => outcomes[e.id] === 'right').length,
    wrong: review.length,
    skipped: shown.filter((e) => outcomes[e.id] === 'skipped').length,
    review,
  }
}

export interface LessonSource {
  readonly units: readonly { readonly lessons: readonly Lesson[] }[]
}

/** The lesson after this one in the path, across units and levels given in order; null after the last or for one not in the path. */
export function nextLesson(levels: readonly LessonSource[], lessonId: string): Lesson | null {
  const all = levels.flatMap((level) => level.units.flatMap((unit) => unit.lessons))
  const at = all.findIndex((lesson) => lesson.id === lessonId)
  return at < 0 ? null : (all[at + 1] ?? null)
}
