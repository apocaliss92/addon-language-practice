import { runComplete, type LessonRecord } from '../../shared/progress.js'

/**
 * How opening a lesson goes: a lesson not begun starts at its intro; one left half-way resumes at the next
 * exercise with no intro; a finished one starts again (`repeat`: the caller opens a new run) at the intro.
 */
export interface LessonStart {
  readonly kind: 'new' | 'resume' | 'repeat'
  readonly intro: boolean
  /** Exercises of the current run already answered or skipped: the player starts after them. */
  readonly doneIds: readonly string[]
}

export function lessonStart(record: LessonRecord | undefined, exerciseIds: readonly string[]): LessonStart {
  if (runComplete(record, exerciseIds)) return { kind: 'repeat', intro: true, doneIds: [] }
  const doneIds = exerciseIds.filter((id) => record?.outcomes[id] !== undefined)
  return doneIds.length > 0 ? { kind: 'resume', intro: false, doneIds } : { kind: 'new', intro: true, doneIds: [] }
}
