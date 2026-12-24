import type { Exercise, Level, LevelContent } from '../../../shared/content-schema.js'
import type { LessonOutcome, LessonRecord } from '../../../shared/progress.js'

/** An exercise the review may ask: where it comes from. */
export interface PoolExercise {
  readonly exercise: Exercise
  readonly lessonId: string
  readonly level: Level
  /** Made by the app from words already met, not read from a lesson: it needs no first answer to be asked. */
  readonly made?: 'sentence' | 'form'
}

/** Every exercise of the levels of one language pair that are on the device. */
export function poolOf(modules: readonly LevelContent[], pair: string): readonly PoolExercise[] {
  return modules
    .filter((m) => `${m.from}-${m.to}` === pair)
    .flatMap((m) => m.units.flatMap((u) => u.lessons.flatMap((lesson) => lesson.exercises.map((exercise): PoolExercise => ({ exercise, lessonId: lesson.id, level: m.level })))))
}

/** How an exercise last ended in a lesson, and at which run. */
export interface LessonAnswer {
  readonly outcome: LessonOutcome
  readonly run: number
}

/** The last recorded outcome of one exercise: the current run's, else the newest earlier run that has one. */
export function lastAnswer(record: LessonRecord | undefined, exerciseId: string): LessonAnswer | null {
  if (record === undefined) return null
  const current = record.outcomes[exerciseId]
  if (current !== undefined) return { outcome: current, run: record.run }
  for (const earlier of record.earlier ?? []) {
    const outcome = earlier.outcomes[exerciseId]
    if (outcome !== undefined) return { outcome, run: earlier.run }
  }
  return null
}
