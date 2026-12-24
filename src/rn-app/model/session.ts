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
  /** The wrong answer of a first attempt, as the learner gave it, for the exercises where it is text worth showing again. */
  readonly shown: Readonly<Record<string, string>>
  /** How many times one exercise may be asked: 1 where nothing is taught (placement). */
  readonly maxAsks: number
  /** Skipped for THIS session only: nothing here is stored beyond it. */
  readonly skipped: readonly SkillGroup[]
  /** Ids of the exercises this device does not show: dropped from the queue, never stored, never counted. */
  readonly hidden: readonly string[]
  /** Answered wrong first and right on a later ask: the mistakes that were reviewed. */
  readonly recovered: readonly string[]
  /** Passed over with "Next" in a lesson already done: never stored, never counted, nothing to do with a skip. */
  readonly passed: readonly string[]
  /** The ones passed over since the last answer, oldest first: "Back" goes through these. An answer is never taken back. */
  readonly back: readonly string[]
}

/** An exercise that left the queue for good, with how its first attempt went. */
export interface Settled {
  readonly exercise: Exercise
  readonly outcome: Outcome
  /** The wrong first answer as given, null when there is none worth showing. */
  readonly shown?: string | null
}

export interface Step {
  readonly session: Session
  readonly settled: readonly Settled[]
  /** An exercise just answered wrong that will be asked again: its first attempt is `wrong`, to be stored before the learner can leave. */
  readonly waiting: readonly Settled[]
}

export function groupOf(exercise: Exercise): SkillGroup | null {
  if (exercise.type === 'pronunciation') return 'speaking'
  if (exercise.type === 'listening' || exercise.type === 'dictation') return 'listening'
  return null
}

/**
 * `doneIds` are the exercises a part-way lesson already finished: they are not asked again. `shown` says
 * which exercises this device can ask; the others are settled by `settleHidden`.
 */
export function startSession(exercises: readonly Exercise[], doneIds: readonly string[] = [], maxAsks: number = MAX_ASKS, shown: (exercise: Exercise) => boolean = () => true): Session {
  return {
    maxAsks,
    exercises,
    queue: exercises.map((e) => e.id).filter((id) => !doneIds.includes(id)),
    asks: {},
    first: {},
    shown: {},
    skipped: [],
    recovered: [],
    passed: [],
    back: [],
    hidden: exercises.filter((e) => !shown(e)).map((e) => e.id),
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
export function recordResult(session: Session, grade: Grade, answer: string | null = null): Step {
  const exercise = currentExercise(session)
  if (exercise === null) return { session, settled: [], waiting: [] }
  const asked = (session.asks[exercise.id] ?? 0) + 1
  const first = session.first[exercise.id] ?? outcomeOfGrade(grade)
  const rest = session.queue.slice(1)
  const again = !isRight(grade) && grade !== 'ungraded' && asked < session.maxAsks
  const next: Session = {
    ...session,
    queue: again ? [...rest, exercise.id] : rest,
    asks: { ...session.asks, [exercise.id]: asked },
    first: { ...session.first, [exercise.id]: first },
    shown: session.first[exercise.id] === undefined && first === 'wrong' && answer !== null ? { ...session.shown, [exercise.id]: answer } : session.shown,
    recovered: first === 'wrong' && isRight(grade) ? [...session.recovered, exercise.id] : session.recovered,
    back: [],
  }
  const entry: Settled = { exercise, outcome: first, shown: next.shown[exercise.id] ?? null }
  return { session: next, settled: again ? [] : [entry], waiting: again && first === 'wrong' ? [entry] : [] }
}

/**
 * The learner cannot speak, or cannot listen, right now: every exercise of that group in this session is
 * skipped, the one on screen and the ones to come. One already answered wrong and waiting to be asked
 * again keeps its wrong first attempt and is settled as it stood.
 */
export function skipGroup(session: Session, group: SkillGroup): Step {
  if (session.skipped.includes(group)) return { session, settled: [], waiting: [] }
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
    settled.push({ exercise, outcome, shown: session.shown[id] ?? null })
  }
  return { session: { ...session, queue, first, back: [], skipped: [...session.skipped, group] }, settled, waiting: [] }
}

/**
 * The learner goes on without answering (a lesson already done): the exercise leaves the queue and NOTHING is settled,
 * so no mistake, no word for the review and no stored `skipped` (which would skip its whole group, see `heldSkips`).
 * One answered wrong before and waiting to be asked again was stored then, and stays wrong.
 */
export function passOver(session: Session): Session {
  const id = session.queue[0]
  if (id === undefined) return session
  return { ...session, queue: session.queue.slice(1), passed: [...session.passed, id], back: [...session.back, id] }
}

/** Back to the exercise just passed over; the session as it is when the one before was answered. */
export function goBack(session: Session): Session {
  const id = session.back.at(-1)
  if (id === undefined) return session
  return { ...session, queue: [id, ...session.queue], passed: session.passed.filter((p) => p !== id), back: session.back.slice(0, -1) }
}

/** Every exercise the device does not show leaves the queue: not asked, not stored, not counted. */
function dropHidden(session: Session): Session {
  return { ...session, queue: session.queue.filter((id) => !session.hidden.includes(id)) }
}

export interface OpenOptions {
  /** Exercises of a part-way run that already have an outcome. */
  readonly doneIds: readonly string[]
  readonly maxAsks: number
  readonly shown: (exercise: Exercise) => boolean
  /** Groups the learner skipped earlier in this run: the skip holds for the rest of the lesson. */
  readonly held: readonly SkillGroup[]
}

/**
 * The session a lesson opens with. What the device does not show is dropped (nothing stored); a skip the learner made
 * earlier in the run still holds, so the rest of that group is skipped and stored now.
 */
export function openSession(exercises: readonly Exercise[], options: OpenOptions): Step {
  let step: Step = { session: dropHidden(startSession(exercises, options.doneIds, options.maxAsks, options.shown)), settled: [], waiting: [] }
  for (const group of options.held) {
    const next = skipGroup(step.session, group)
    step = { session: next.session, settled: [...step.settled, ...next.settled], waiting: [] }
  }
  return step
}

/** The groups the learner skipped in the stored run: a group with a stored `skipped` outcome. A hidden exercise is never stored, so every stored skip is the learner's. */
export function heldSkips(outcomes: Readonly<Record<string, Outcome>>, exercises: readonly Exercise[]): readonly SkillGroup[] {
  const groups = exercises.flatMap((e) => {
    const group = groupOf(e)
    return group !== null && outcomes[e.id] === 'skipped' ? [group] : []
  })
  return [...new Set(groups)]
}

/** How far the lesson is, over the exercises shown: the ones no longer in the queue, out of all of them. */
export function progressOf(session: Session): { readonly done: number; readonly total: number } {
  const shown = session.exercises.filter((e) => !session.hidden.includes(e.id))
  return { done: shown.filter((e) => !session.queue.includes(e.id)).length, total: shown.length }
}

export interface SessionSummary {
  /** Right over (right + wrong) of the first attempts. Skipped and ungraded count for nothing; with nothing graded it is null, never a number. */
  readonly score: number | null
  readonly right: number
  readonly wrong: number
  /** Of the wrong ones, how many were then answered right on a later ask. */
  readonly recovered: number
  /** Skipped by the learner. */
  readonly skipped: number
  /** Passed over without an answer: in no other count here. */
  readonly passed: number
  /** The first attempt of each exercise by id, for a caller that needs them one by one (placement). */
  readonly first: Readonly<Record<string, Outcome>>
}

export function summarise(session: Session): SessionSummary {
  const outcomes = Object.values(session.first)
  const right = outcomes.filter((o) => o === 'right').length
  const wrong = outcomes.filter((o) => o === 'wrong').length
  const skipped = outcomes.filter((o) => o === 'skipped').length
  return { score: right + wrong === 0 ? null : right / (right + wrong), right, wrong, recovered: session.recovered.length, skipped, passed: session.passed.filter((id) => session.first[id] === undefined).length, first: session.first }
}
