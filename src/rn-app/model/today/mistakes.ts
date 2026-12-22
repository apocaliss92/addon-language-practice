import type { Progress } from '../../../shared/progress.js'
import { markersOf } from './markers.js'

const RIGHT_KINDS = new Set(['right', 'trainedRight'])
const WRONG_KINDS = new Set(['wrong', 'trainedWrong'])
import { lastAnswer, type PoolExercise } from './pool.js'

/** How a review or a free training last ended for one exercise, on a day before today: only right and wrong say anything. */
interface ReviewAnswer {
  readonly right: boolean
  readonly run: number
}

/** The newest review answer per exercise from the days before `today` (the newest day wins). */
function reviewAnswers(progress: Progress, today: string): ReadonlyMap<string, ReviewAnswer> {
  const answers = new Map<string, ReviewAnswer>()
  for (const day of Object.keys(progress.daily).toSorted()) {
    if (day >= today) continue
    for (const marker of markersOf(progress.daily[day])) {
      if (RIGHT_KINDS.has(marker.kind) || WRONG_KINDS.has(marker.kind)) answers.set(marker.id, { right: RIGHT_KINDS.has(marker.kind), run: marker.run })
    }
  }
  return answers
}

/** What the learner knows of one exercise: it was answered at some point, and whether its last answer was wrong. */
export interface Standing {
  readonly seen: boolean
  readonly mistake: boolean
}

/**
 * A mistake is an exercise whose last recorded answer is wrong. That answer is read from two places: the
 * lesson record (this run, else the newest of the runs it keeps) and the review markers of the days before
 * today. The newer one wins, and "newer" is the lesson run: a review of run 3 outranks the lesson's answer
 * at run 3 or earlier, a lesson at run 4 outranks that review. A right review answer takes the exercise
 * off the list; a wrong one puts it on, even where the lesson was right. Today's own markers are not read,
 * so answering never moves an exercise between groups while the day's plan is being done.
 */
export function standingsOf(progress: Progress, pool: readonly PoolExercise[], today: string): ReadonlyMap<string, Standing> {
  const reviews = reviewAnswers(progress, today)
  const standings = new Map<string, Standing>()
  for (const { exercise, lessonId } of pool) {
    const lesson = lastAnswer(progress.completed[lessonId], exercise.id)
    const review = reviews.get(exercise.id)
    const reviewWins = review !== undefined && (lesson === null || review.run >= lesson.run)
    const mistake = reviewWins ? !review.right : lesson !== null && lesson.outcome === 'wrong'
    const lessonSeen = lesson !== null && lesson.outcome !== 'skipped'
    standings.set(exercise.id, { seen: lessonSeen || review !== undefined, mistake })
  }
  return standings
}
