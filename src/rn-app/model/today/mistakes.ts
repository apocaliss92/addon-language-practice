import { effectiveStanding, legacyMistakes, type Mistake } from '../../../shared/mistakes.js'
import type { Progress } from '../../../shared/progress.js'
import { markersOf } from '../../../shared/markers.js'
import { lastAnswer, type PoolExercise } from './pool.js'

/** What the learner knows of one exercise: it was answered at some point, whether it is a mistake, and the wrong answer that was shown. */
export interface Standing {
  /** True from the start for an exercise the app makes: its pool holds only words already met. */
  readonly seen: boolean
  readonly mistake: boolean
  /** The last wrong answer as the learner gave it; '' when none is stored. */
  readonly wrong: string
  /** When the last wrong answer was given (ISO); '' when there is none. */
  readonly at: string
}

/** The ids with a review answer (right or wrong) on a day before `today`: they were met even when no lesson answered them. */
function reviewed(progress: Progress, today: string): ReadonlySet<string> {
  const ids = new Set<string>()
  for (const day of Object.keys(progress.daily)) {
    if (day >= today) continue
    for (const marker of markersOf(progress.daily[day])) if (marker.kind === 'right' || marker.kind === 'wrong') ids.add(marker.id)
  }
  return ids
}

/**
 * A mistake is an exercise on the mistakes list (`shared/mistakes.ts`) that has not been answered right twice
 * in a row since, or, for an exercise this phone has no entry for, what an older app left (a wrong lesson
 * answer, a `w` marker). It is read as it stood when `today` began, so answering during the day neither moves
 * an exercise between groups nor shrinks the plan; the free lists ask for the day after, which includes today.
 */
export function standingsOf(progress: Progress, pool: readonly PoolExercise[], today: string): ReadonlyMap<string, Standing> {
  const legacy = legacyMistakes(progress, today)
  const met = reviewed(progress, today)
  const standings = new Map<string, Standing>()
  for (const { exercise, lessonId, made } of pool) {
    const entry: Mistake | null = progress.mistakes[exercise.id] ?? legacy.get(exercise.id) ?? null
    const lesson = lastAnswer(progress.completed[lessonId], exercise.id)
    const lessonSeen = lesson !== null && lesson.outcome !== 'skipped'
    standings.set(exercise.id, { seen: made !== undefined || lessonSeen || met.has(exercise.id) || progress.mistakes[exercise.id] !== undefined, mistake: entry !== null && effectiveStanding(entry, today), wrong: entry?.wrong ?? '', at: entry?.at ?? '' })
  }
  return standings
}
