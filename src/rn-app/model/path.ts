/**
 * The path screens' data: the units of a level in order, the state of each lesson (done, half-way, next),
 * and where Continue goes. Pure: it reads the content and the progress and draws nothing.
 */
import type { Lesson, LevelContent, UnitFile } from '../../shared/content-schema.js'
import { exercisesDone, lessonFinished, lessonScoreOf, unitDone, type Progress } from '../../shared/progress.js'
import type { DeviceCapabilities } from '../capabilities.js'
import { askableIds, countedShape } from './lesson-ids.js'
import { isShown } from './shown.js'

export type LessonState = 'done' | 'in-progress' | 'next' | 'open'

export interface LessonRow {
  readonly lesson: Lesson
  readonly state: LessonState
  readonly done: number
  readonly total: number
  /** Null until something in the lesson was graded. */
  readonly score: number | null
}

export type UnitState = 'done' | 'in-progress' | 'not-started'

export interface ReadyUnitRow {
  readonly kind: 'ready'
  readonly number: number
  readonly unit: UnitFile
  readonly state: UnitState
  readonly lessons: readonly LessonRow[]
  readonly lessonsDone: number
  /** Exercises done over exercises, 0..1: the ring around the unit's number. */
  readonly fraction: number
  /** The lesson left half-way, if any. */
  readonly resume: LessonRow | null
}

/** Why a listed unit is not here: its file was damaged, it was written for a newer app, or it could not be fetched (no network, a refusal). */
export type GapReason = 'damaged' | 'unreachable' | 'newer-app'

/** A unit the hub lists whose file the loader left out; `position` is its place in the level's list. */
export interface UnitGap {
  readonly id: string
  readonly title: string
  readonly position: number
  readonly reason: GapReason
}

export interface GapUnitRow {
  readonly kind: 'gap'
  readonly number: number
  readonly id: string
  readonly title: string
  readonly reason: GapReason
}

export type UnitRow = ReadyUnitRow | GapUnitRow

function lessonRows(unit: UnitFile, progress: Progress, caps: DeviceCapabilities): readonly LessonRow[] {
  const rows = unit.lessons.map((lesson) => {
    // Counted over what this device shows: an exercise it cannot do is neither done nor left.
    const ids = askableIds(progress.completed[lesson.id], lesson.exercises, caps)
    // A lesson with nothing this device can do has nothing left to do here: it counts as done, never as "next" forever.
    const finished = ids.length === 0 || lessonFinished(progress, lesson.id, ids)
    // A lesson finished as a whole may carry no per-exercise outcome: it counts in full.
    const done = finished ? ids.length : exercisesDone(progress, lesson.id, ids)
    const state: LessonState = finished ? 'done' : done > 0 ? 'in-progress' : 'open'
    return { lesson, state, done, total: ids.length, score: lessonScoreOf(progress, lesson.id, ids) }
  })
  const next = rows.findIndex((r) => r.state !== 'done')
  return rows.map((row, i) => (i === next && row.state === 'open' ? { ...row, state: 'next' as const } : row))
}

function readyRow(unit: UnitFile, number: number, progress: Progress, caps: DeviceCapabilities): ReadyUnitRow {
  const lessons = lessonRows(unit, progress, caps)
  const total = lessons.reduce((sum, l) => sum + l.total, 0)
  const done = lessons.reduce((sum, l) => sum + l.done, 0)
  const state: UnitState = unitDone({ lessons: unit.lessons.map((lesson) => countedShape(progress, lesson, caps)).filter((lesson) => lesson.exercises.length > 0) }, progress) ? 'done' : done > 0 ? 'in-progress' : 'not-started'
  return {
    kind: 'ready',
    number,
    unit,
    state,
    lessons,
    lessonsDone: lessons.filter((l) => l.state === 'done').length,
    fraction: state === 'done' ? 1 : total === 0 ? 0 : done / total,
    resume: lessons.find((l) => l.state === 'in-progress') ?? null,
  }
}

/** The units of a level in the hub's order: those read, with the ones left out put back in their place. */
export function unitRows(module: LevelContent, gaps: readonly UnitGap[], progress: Progress, caps: DeviceCapabilities): readonly UnitRow[] {
  const rows: UnitRow[] = []
  const ready = [...module.units]
  const total = ready.length + gaps.length
  for (let position = 0; position < total; position++) {
    const gap = gaps.find((g) => g.position === position)
    const unit = gap === undefined ? ready.shift() : undefined
    if (gap !== undefined) rows.push({ kind: 'gap', number: position + 1, id: gap.id, title: gap.title, reason: gap.reason })
    else if (unit !== undefined) rows.push(readyRow(unit, position + 1, progress, caps))
  }
  return rows
}

export interface ContinueTarget {
  readonly unit: ReadyUnitRow
  readonly lesson: LessonRow
}

/** A lesson left half-way first, then the first one not finished; null when the level is done (or nothing of it is here). */
export function continueTarget(rows: readonly UnitRow[]): ContinueTarget | null {
  const ready = rows.filter((r): r is ReadyUnitRow => r.kind === 'ready')
  for (const state of ['in-progress', 'next'] as const) {
    for (const unit of ready) {
      const lesson = unit.lessons.find((l) => l.state === state)
      if (lesson !== undefined) return { unit, lesson }
    }
  }
  return null
}

/** Whether every unit of the level is on this device: none left out of the load, none the hub lists and was not read. */
export function levelHere(rows: readonly UnitRow[], listed: readonly { readonly id: string }[]): boolean {
  const here = new Set(rows.flatMap((r) => (r.kind === 'ready' ? [r.unit.id] : [])))
  return rows.length > 0 && rows.every((r) => r.kind === 'ready') && listed.every((unit) => here.has(unit.id))
}

/** A unit the hub lists for a level, with how many exercises it holds. */
export interface ListedUnit {
  readonly id: string
  readonly exercises: number
}

/**
 * How far a level is, 0..100: the exercises done over every exercise the hub lists for it. It counts only what
 * it can see: when a listed unit is not on the device (damaged, not fetched) the exercises of that unit are not
 * known here and a percent would be a guess, so it answers null and the caller says how many units it holds instead.
 */
export function levelPercent(module: LevelContent, listedUnits: readonly ListedUnit[], progress: Progress, caps: DeviceCapabilities): number | null {
  if (listedUnits.some((listed) => !module.units.some((unit) => unit.id === listed.id))) return null
  const lessons = module.units.flatMap((u) => u.lessons)
  // The hub's count includes the exercises this device cannot do; they are not part of its level.
  const hidden = lessons.reduce((sum, lesson) => sum + lesson.exercises.filter((e) => !isShown(e, caps)).length, 0)
  const listed = listedUnits.reduce((sum, unit) => sum + unit.exercises, 0) - hidden
  if (listed <= 0) return 0
  const done = lessons.reduce((sum, lesson) => {
    const ids = askableIds(progress.completed[lesson.id], lesson.exercises, caps)
    return sum + (lessonFinished(progress, lesson.id, ids) ? ids.length : exercisesDone(progress, lesson.id, ids))
  }, 0)
  return Math.min(100, Math.round((done / listed) * 100))
}
