import type { Exercise, LevelContent } from '../../../shared/content-schema.js'
import type { Progress } from '../../../shared/progress.js'
import type { DeviceCapabilities } from '../../capabilities.js'
import type { GenderLabel } from '../grade.js'
import { reviewLine } from '../review-line.js'
import { activityOf, activityStates } from '../today/activities.js'
import { standingsOf } from '../today/mistakes.js'
import type { PoolExercise } from '../today/pool.js'
import type { Turn } from '../today/run.js'
import type { RowGroup } from './paging.js'
import { nextDay } from './training.js'

/** One mistake: the right form to remember and why, and the wrong answer that was given when it was stored ('' for the types where there is none worth showing: a match, a gender, a reading). */
export interface MistakeRow {
  readonly id: string
  readonly lessonId: string
  readonly line: string
  readonly explanation: string
  readonly wrong: string
  readonly exercise: Exercise
}

export interface Mistakes {
  /** The mistakes this phone can ask again, grouped by the unit they come from, in the content's order. */
  readonly groups: readonly RowGroup<MistakeRow>[]
  readonly rows: readonly MistakeRow[]
  /** The mistakes in exercises this phone cannot run (listening, speaking): counted, kept, never listed. */
  readonly blocked: number
}

/**
 * The learner's mistakes: the exercises whose last answer is wrong, by the same rule the daily review uses. Today's answers
 * count here at once (a mistake answered right a minute ago is already off the list), where the day's plan ignores them.
 */
export function mistakesOf(progress: Progress, pool: readonly PoolExercise[], unitOf: ReadonlyMap<string, string>, day: string, caps: DeviceCapabilities, genderLabel: GenderLabel): Mistakes {
  const standings = standingsOf(progress, pool, nextDay(day))
  const cannot = new Set(activityStates(caps).filter((s) => s.reason !== null).map((s) => s.id))
  const wrong = pool.filter((p) => standings.get(p.exercise.id)?.mistake === true)
  const runnable = wrong.filter((p) => !cannot.has(activityOf(p.exercise)))
  const rows = runnable.map((p): MistakeRow => ({ id: p.exercise.id, lessonId: p.lessonId, line: reviewLine(p.exercise, genderLabel), explanation: p.exercise.explanation, wrong: standings.get(p.exercise.id)?.wrong ?? '', exercise: p.exercise }))
  const titles = [...new Set(rows.map((r) => unitOf.get(r.lessonId) ?? ''))]
  const groups = titles.map((title): RowGroup<MistakeRow> => ({ title, rows: rows.filter((r) => (unitOf.get(r.lessonId) ?? '') === title) }))
  return { groups, rows, blocked: wrong.length - runnable.length }
}

const SECONDS_PER_MISTAKE = 25

/** About how long training `count` mistakes takes, in whole minutes, at least one. */
export const estimateMinutes = (count: number): number => Math.max(1, Math.round((count * SECONDS_PER_MISTAKE) / 60))

/** The title of the unit each lesson belongs to, for grouping a list by unit. */
export function unitTitles(modules: readonly LevelContent[]): ReadonlyMap<string, string> {
  return new Map(modules.flatMap((m) => m.units.flatMap((unit) => unit.lessons.map((lesson): [string, string] => [lesson.id, unit.title]))))
}

/** Training the mistakes: one free turn per exercise, in the order of the list. */
export const mistakeTurns = (rows: readonly MistakeRow[]): readonly Turn[] => rows.map((r): Turn => ({ kind: 'exercise', id: r.id, group: 'free', again: false }))
