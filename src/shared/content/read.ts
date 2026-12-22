/**
 * Reading content on the phone. The schemas in this folder are the one definition of the format and they are
 * STRICT: the build refuses a key it does not know, so an author's typo is an error. A phone is the other
 * way round - content written for a newer app must still open - so the same schemas are read through
 * `readContent`, which
 *
 *  1. looks at `schemaVersion` first and answers `needs-newer-app` for a version this build predates;
 *  2. drops every key the schema reports as unknown (the schema says which, at which path) and parses again;
 *  3. for a unit or a placement test, skips an exercise whose `type` this build does not know, keeps the
 *     others, and drops a lesson that has none left - the lesson is read without it, so it can be finished
 *     without it, and nothing about it is ever recorded.
 *
 * Whatever else does not parse is `unreadable`, with the reason. Nothing is replaced by a default.
 */
import type { z } from 'zod'
import { CONTENT_SCHEMA_VERSION } from './common.js'
import { EXERCISE_TYPES } from './exercise.js'
import { PlacementTestSchema, UnitFileSchema, type PlacementTest, type UnitFile } from './lesson.js'

export interface SkippedPart {
  readonly kind: 'exercise' | 'lesson'
  /** The lesson it belonged to (or the lesson itself), when it has one. */
  readonly lessonId: string | null
  readonly exerciseId: string | null
  /** The `type` this build does not know. */
  readonly type: string | null
}

export type ContentFailure =
  | { readonly ok: false; readonly reason: 'needs-newer-app'; readonly found: number }
  | { readonly ok: false; readonly reason: 'unreadable'; readonly message: string }
export type ContentRead<T> = { readonly ok: true; readonly value: T; readonly skipped: readonly SkippedPart[] } | ContentFailure

/** A content file that cannot be shown, thrown by the app's client so a caller can tell it from a network failure. */
export class ContentUnreadableError extends Error {
  constructor(readonly failure: ContentFailure) {
    super(failure.reason === 'needs-newer-app' ? `this content needs a newer app (schema ${failure.found})` : failure.message)
    this.name = 'ContentUnreadableError'
  }
}

/** The value, or a `ContentUnreadableError`. */
export function contentOrThrow<T>(read: ContentRead<T>): T {
  if (read.ok) return read.value
  throw new ContentUnreadableError(read)
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

function childOf(node: unknown, key: PropertyKey): unknown {
  if (Array.isArray(node) && typeof key === 'number') return node[key]
  if (isRecord(node) && typeof key === 'string') return node[key]
  return undefined
}

const MAX_PASSES = 50

/** Parses `raw`, dropping the keys a strict schema does not know until only real faults are left. */
function parseDroppingUnknownKeys<T>(schema: z.ZodType<T>, raw: unknown): ContentRead<T> {
  const value: unknown = structuredClone(raw)
  for (let pass = 0; pass < MAX_PASSES; pass += 1) {
    const result = schema.safeParse(value)
    if (result.success) return { ok: true, value: result.data, skipped: [] }
    let dropped = 0
    for (const issue of result.error.issues) {
      if (issue.code !== 'unrecognized_keys') continue
      let node: unknown = value
      for (const key of issue.path) node = childOf(node, key)
      if (!isRecord(node)) continue
      for (const key of issue.keys) {
        if (Object.hasOwn(node, key)) {
          delete node[key]
          dropped += 1
        }
      }
    }
    if (dropped === 0) return { ok: false, reason: 'unreadable', message: result.error.issues.slice(0, 3).map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') }
  }
  return { ok: false, reason: 'unreadable', message: 'too many unknown keys' }
}

/** The newer-app answer when the file's own `schemaVersion` is above this build's; null otherwise. */
function newerThanThisApp(raw: unknown): ContentFailure | null {
  const version = isRecord(raw) ? raw['schemaVersion'] : undefined
  return typeof version === 'number' && version > CONTENT_SCHEMA_VERSION ? { ok: false, reason: 'needs-newer-app', found: version } : null
}

export function readContent<T>(schema: z.ZodType<T>, raw: unknown): ContentRead<T> {
  return newerThanThisApp(raw) ?? parseDroppingUnknownKeys(schema, raw)
}

const knownType = (type: unknown): boolean => typeof type === 'string' && EXERCISE_TYPES.some((t) => t === type)
const idOf = (value: unknown): string | null => {
  const id = isRecord(value) ? value['id'] : undefined
  return typeof id === 'string' ? id : null
}

/** What was found wrong with the data itself (not a newer kind): where, and why. */
const damage = (path: string, why: string): ContentFailure => ({ ok: false, reason: 'unreadable', message: `${path}: ${why}` })

/** The `type` of an exercise this build does not know, `null` when it is known, or the damage when there is no type to speak of. */
function unknownKind(exercise: unknown, path: string): { readonly type: string | null; readonly damaged: ContentFailure | null } {
  if (!isRecord(exercise)) return { type: null, damaged: damage(path, 'not an exercise') }
  const type = exercise['type']
  if (typeof type !== 'string') return { type: null, damaged: damage(`${path}.type`, 'missing or not a string') }
  return { type: knownType(type) ? null : type, damaged: null }
}

/** A copy of `lessons` without the exercises of an unknown kind (a string `type` this build does not list), and without a lesson left empty by that. A missing or non-string type is damage, not a newer kind. */
function withoutUnknownExercises(lessons: readonly unknown[], skipped: SkippedPart[]): { readonly kept: unknown[]; readonly damaged: ContentFailure | null } {
  const kept: unknown[] = []
  for (const [at, lesson] of lessons.entries()) {
    const exercises = isRecord(lesson) ? lesson['exercises'] : undefined
    if (!isRecord(lesson) || !Array.isArray(exercises)) {
      kept.push(lesson)
      continue
    }
    const lessonId = idOf(lesson)
    const known: unknown[] = []
    for (const [index, exercise] of exercises.entries()) {
      const found = unknownKind(exercise, `lessons.${at}.exercises.${index}`)
      if (found.damaged !== null) return { kept, damaged: found.damaged }
      if (found.type === null) known.push(exercise)
      else skipped.push({ kind: 'exercise', lessonId, exerciseId: idOf(exercise), type: found.type })
    }
    if (known.length === 0 && exercises.length > 0) {
      skipped.push({ kind: 'lesson', lessonId, exerciseId: null, type: null })
      continue
    }
    kept.push({ ...lesson, exercises: known })
  }
  return { kept, damaged: null }
}

export function readUnit(raw: unknown): ContentRead<UnitFile> {
  const newer = newerThanThisApp(raw)
  if (newer !== null) return newer
  const skipped: SkippedPart[] = []
  const lessons = isRecord(raw) ? raw['lessons'] : undefined
  let pruned = raw
  if (isRecord(raw) && Array.isArray(lessons)) {
    const cut = withoutUnknownExercises(lessons, skipped)
    if (cut.damaged !== null) return cut.damaged
    pruned = { ...raw, lessons: cut.kept }
  }
  const read = parseDroppingUnknownKeys(UnitFileSchema, pruned)
  return read.ok ? { ...read, skipped } : read
}

export function readPlacement(raw: unknown): ContentRead<PlacementTest> {
  const newer = newerThanThisApp(raw)
  if (newer !== null) return newer
  const skipped: SkippedPart[] = []
  const items = isRecord(raw) ? raw['items'] : undefined
  let pruned = raw
  if (isRecord(raw) && Array.isArray(items)) {
    const kept: unknown[] = []
    for (const [at, entry] of items.entries()) {
      const exercise = isRecord(entry) ? entry['exercise'] : undefined
      const found = unknownKind(exercise, `items.${at}.exercise`)
      if (found.damaged !== null) return found.damaged
      if (found.type === null) kept.push(entry)
      else skipped.push({ kind: 'exercise', lessonId: null, exerciseId: idOf(exercise), type: found.type })
    }
    pruned = { ...raw, items: kept }
  }
  const read = parseDroppingUnknownKeys(PlacementTestSchema, pruned)
  return read.ok ? { ...read, skipped } : read
}
