import { dayKey, normalizeDays, type LessonRecord, type Progress } from '../progress.js'

/** A lesson finished whole at `score` (a spec fixture: the app records exercise by exercise). */
export function finishLesson(progress: Progress, lessonId: string, score: number, now: Date, zone: string): Progress {
  const record: LessonRecord = { best: score, at: now.toISOString(), finished: true, run: 0, outcomes: {} }
  const previous = progress.completed[lessonId]
  const best = previous?.best === null || previous === undefined ? score : Math.max(previous.best, score)
  return {
    ...progress,
    completed: { ...progress.completed, [lessonId]: { ...record, best, run: previous?.run ?? 0, outcomes: previous?.outcomes ?? {} } },
    days: normalizeDays([...progress.days, dayKey(now, zone)]),
    updatedAt: now.toISOString(),
  }
}

/** A lesson shaped as the content has it, for the functions that need its exercise ids. */
export function lessonOf(id: string, exerciseIds: readonly string[]): { readonly id: string; readonly exercises: readonly { readonly id: string }[] } {
  return { id, exercises: exerciseIds.map((e) => ({ id: e })) }
}
