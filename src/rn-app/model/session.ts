import type { Exercise } from '../../shared/content-schema.js'
import { isRight, type Grade } from './grade.js'

/** The two kinds of exercise a learner may be unable to do right now. */
export type SkillGroup = 'speaking' | 'listening'

/**
 * How an exercise ended, by its FIRST attempt. `skipped` is neither right nor wrong; `ungraded` is a
 * pronunciation nothing listened to.
 */
export type Outcome = 'right' | 'wrong' | 'ungraded' | 'skipped'

/** An exercise is asked at most this many times: a wrong one comes back, but never forever. */
export const MAX_ASKS = 3

export interface Session {
  readonly exercises: readonly Exercise[]
  /** Ids still to ask, in order; a wrong one is put back at the end. */
  readonly queue: readonly string[]
  readonly asks: Readonly<Record<string, number>>
  /** The first attempt of every exercise that was asked or skipped. */
  readonly first: Readonly<Record<string, Outcome>>
  /** How many times one exercise may be asked: 1 where nothing is taught (placement). */
  readonly maxAsks: number
  /** Skipped for THIS session only: nothing here is stored beyond it. */
  readonly skipped: readonly SkillGroup[]
}

/** An exercise that left the queue for good, with how its first attempt went. */
export interface Settled {
  readonly exercise: Exercise
  readonly outcome: Outcome
}

export interface Step {
  readonly session: Session
  readonly settled: readonly Settled[]
}

export function groupOf(exercise: Exercise): SkillGroup | null {
  if (exercise.type === 'pronunciation') return 'speaking'
  if (exercise.type === 'listening' || exercise.type === 'dictation') return 'listening'
  return null
}

/** `doneIds` are the exercises a part-way lesson already finished: they are not asked again. */
export function startSession(exercises: readonly Exercise[], doneIds: readonly string[] = [], maxAsks: number = MAX_ASKS): Session {
  return {
    maxAsks,
    exercises,
    queue: exercises.map((e) => e.id).filter((id) => !doneIds.includes(id)),
    asks: {},
    first: {},
    skipped: [],
  }
}

function exerciseOf(session: Session, id: string): Exercise | undefined {
  return session.exercises.find((e) => e.id === id)
}

export function currentExercise(session: Session): Exercise | null {
  const id = session.queue[0]
  return id === undefined ? null : (exerciseOf(session, id) ?? null)
}

/** How many times the current exercise has been asked already; the choice shuffle seeds from it. */
export function attemptOf(session: Session, exerciseId: string): number {
  return session.asks[exerciseId] ?? 0
}

export function isOver(session: Session): boolean {
  return session.queue.length === 0
}

function outcomeOfGrade(grade: Grade): Outcome {
  if (grade === 'ungraded') return 'ungraded'
  return isRight(grade) ? 'right' : 'wrong'
}

/**
 * The current exercise was answered. Right (or ungraded) settles it. A wrong one goes to the end of
 * the queue and is asked again, until it is right or has been asked `maxAsks` times.
 */
export function recordResult(session: Session, grade: Grade): Step {
  const exercise = currentExercise(session)
  if (exercise === null) return { session, settled: [] }
  const asked = (session.asks[exercise.id] ?? 0) + 1
  const first = session.first[exercise.id] ?? outcomeOfGrade(grade)
  const rest = session.queue.slice(1)
  const again = !isRight(grade) && grade !== 'ungraded' && asked < session.maxAsks
  const next: Session = {
    ...session,
    queue: again ? [...rest, exercise.id] : rest,
    asks: { ...session.asks, [exercise.id]: asked },
    first: { ...session.first, [exercise.id]: first },
  }
  return { session: next, settled: again ? [] : [{ exercise, outcome: first }] }
}

/**
 * The learner cannot speak, or cannot listen, right now: every exercise of that group in this session is
 * skipped, the one on screen and the ones to come. One already answered wrong and waiting to be asked
 * again keeps its wrong first attempt and is settled as it stood.
 */
export function skipGroup(session: Session, group: SkillGroup): Step {
  if (session.skipped.includes(group)) return { session, settled: [] }
  const settled: Settled[] = []
  const first: Record<string, Outcome> = { ...session.first }
  const queue: string[] = []
  for (const id of session.queue) {
    const exercise = exerciseOf(session, id)
    if (exercise === undefined || groupOf(exercise) !== group) {
      queue.push(id)
      continue
    }
    const outcome = first[id] ?? 'skipped'
    first[id] = outcome
    settled.push({ exercise, outcome })
  }
  return { session: { ...session, queue, first, skipped: [...session.skipped, group] }, settled }
}

/** The current exercise cannot be asked on this screen (no player for its type yet): it is skipped, and nothing else is. */
export function skipCurrent(session: Session): Step {
  const exercise = currentExercise(session)
  if (exercise === null) return { session, settled: [] }
  const first = session.first[exercise.id] ?? 'skipped'
  return {
    session: { ...session, queue: session.queue.slice(1), first: { ...session.first, [exercise.id]: first } },
    settled: [{ exercise, outcome: first }],
  }
}

export interface SessionSummary {
  /** Right over (right + wrong) of the first attempts. Skipped and ungraded count for nothing; with nothing graded it is null, never a number. */
  readonly score: number | null
  readonly right: number
  readonly wrong: number
  readonly skipped: number
  /** The first attempt of each exercise by id, for a caller that needs them one by one (placement). */
  readonly first: Readonly<Record<string, Outcome>>
}

export function summarise(session: Session): SessionSummary {
  const outcomes = Object.values(session.first)
  const right = outcomes.filter((o) => o === 'right').length
  const wrong = outcomes.filter((o) => o === 'wrong').length
  const skipped = outcomes.filter((o) => o === 'skipped').length
  return { score: right + wrong === 0 ? null : right / (right + wrong), right, wrong, skipped, first: session.first }
}
