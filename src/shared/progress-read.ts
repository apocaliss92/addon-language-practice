/**
 * Reading a stored progress back: the version-1 document is migrated, and a part that no longer parses
 * is dropped on its own while the rest is kept. The caller learns what was dropped (`dropped`) so it can
 * keep the raw copy before anything is written over it; an unreadable part is never the same thing as
 * "no progress".
 */
import type { z } from 'zod'
import { LevelSchema } from './content-schema.js'
import { applyIdMap, idMapOf } from './id-maps.js'
import { capMistakes, MistakeSchema } from './mistakes.js'
import { isDictionaryId } from './dictionary/ids.js'
import { capWords, StoredWordSchema } from './dictionary/review-words.js'
import { capNotes, NoteSchema } from './notes.js'
import {
  ACTIVITIES,
  activitiesFrom,
  DaySchema,
  DEFAULT_GUESS_WORDS,
  DEFAULT_REMINDER,
  DEFAULT_REVIEW_MINUTES,
  GuessWordsSchema,
  IdSchema,
  LessonRecordSchema,
  MAX_DAILY_BLOCKS,
  normalizeDaily,
  normalizeDays,
  PairSchema,
  PROGRESS_SCHEMA_VERSION,
  ReminderSchema,
  ReviewMinutesSchema,
  ReviewTodaySchema,
  StoredCardSchema,
  type Progress,
} from './progress.js'
import { capStories, StoryRecordSchema } from './story-progress.js'
import { FALLBACK_ZONE, zoneFromUtcOffset } from './time-zone.js'

export interface DroppedPart {
  readonly part: string
  readonly count: number
}

export interface ReadProgress {
  readonly progress: Progress
  /** What could not be read and was left out; empty when the document was whole. */
  readonly dropped: readonly DroppedPart[]
  /** The schema version the document was stored in, when it was not the current one. */
  readonly migratedFrom: number | null
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** A version-1 document as a version-2 shaped value: each part is still validated by `readProgress`. */
function migrateV1(raw: Readonly<Record<string, unknown>>, deviceZone: string): Record<string, unknown> {
  const completed: Record<string, unknown> = {}
  if (isRecord(raw['completed'])) {
    for (const [id, entry] of Object.entries(raw['completed'])) {
      // A lesson done in version 1 was done whole: its score is the best, and it counts as finished.
      completed[id] = isRecord(entry) ? { best: entry['score'], at: entry['at'], finished: true, run: 0, outcomes: {} } : entry
    }
  }
  const days: string[] = []
  const streak = raw['streak']
  if (isRecord(streak) && typeof streak['lastDay'] === 'string' && typeof streak['count'] === 'number') {
    // The run the old counter described, ending on its last day.
    const last = Date.parse(`${streak['lastDay']}T00:00:00.000Z`)
    for (let back = 0; back < Math.min(streak['count'], 1000); back += 1) {
      const at = new Date(last - back * 86_400_000)
      if (Number.isNaN(at.getTime())) break
      days.push(at.toISOString().slice(0, 10))
    }
  }
  let reminder: unknown = raw['reminder']
  if (isRecord(reminder)) {
    const { utcOffsetMin, ...rest } = reminder
    reminder = { ...rest, timeZone: typeof utcOffsetMin === 'number' ? zoneFromUtcOffset(utcOffsetMin) : deviceZone }
  }
  return {
    schemaVersion: PROGRESS_SCHEMA_VERSION,
    pair: raw['pair'],
    level: raw['level'],
    completed,
    cards: raw['cards'],
    days,
    daily: {},
    reminder,
    updatedAt: raw['updatedAt'],
  }
}

function readMap<S extends z.ZodType>(value: unknown, schema: S, part: string, dropped: DroppedPart[]): Record<string, z.infer<S>> {
  const out: Record<string, z.infer<S>> = {}
  if (value === undefined) return out
  if (!isRecord(value)) {
    dropped.push({ part, count: 1 })
    return out
  }
  let bad = 0
  for (const [key, entry] of Object.entries(value)) {
    const parsed = schema.safeParse(entry)
    if (parsed.success && IdSchema.safeParse(key).success) out[key] = parsed.data
    else bad += 1
  }
  if (bad > 0) dropped.push({ part, count: bad })
  return out
}

function readDays(value: unknown, dropped: DroppedPart[]): string[] {
  const days: string[] = []
  if (Array.isArray(value)) {
    let bad = 0
    for (const day of value) {
      const parsed = DaySchema.safeParse(day)
      if (parsed.success) days.push(parsed.data)
      else bad += 1
    }
    if (bad > 0) dropped.push({ part: 'days', count: bad })
  } else if (value !== undefined) {
    dropped.push({ part: 'days', count: 1 })
  }
  return days
}

function readDaily(value: unknown, dropped: DroppedPart[]): Record<string, string[]> {
  const daily: Record<string, string[]> = {}
  if (value === undefined) return daily
  if (!isRecord(value)) {
    dropped.push({ part: 'daily', count: 1 })
    return daily
  }
  let bad = 0
  for (const [day, blocks] of Object.entries(value)) {
    if (!DaySchema.safeParse(day).success || !Array.isArray(blocks)) {
      bad += 1
      continue
    }
    daily[day] = blocks.filter((b): b is string => IdSchema.safeParse(b).success).slice(0, MAX_DAILY_BLOCKS)
  }
  if (bad > 0) dropped.push({ part: 'daily', count: bad })
  return daily
}

/** The parsed value, or the fallback with the part named in `dropped` when it was present but unreadable. */
function readOr<S extends z.ZodType>(schema: S, value: unknown, fallback: z.infer<S>, part: string, dropped: DroppedPart[]): z.infer<S> {
  const parsed = schema.safeParse(value)
  if (parsed.success) return parsed.data
  if (value !== undefined) dropped.push({ part, count: 1 })
  return fallback
}

/**
 * Ids this version does not know are ignored; a set with nothing left (an id that no longer exists, such as
 * a retired activity, was all that was stored) means "everything on", and is not damage.
 */
function readActivities(value: unknown, known: unknown, dropped: DroppedPart[]): Progress['activities'] {
  if (value === undefined) return ACTIVITIES
  if (!Array.isArray(value) || value.some((id) => typeof id !== 'string')) {
    dropped.push({ part: 'activities', count: 1 })
    return ACTIVITIES
  }
  const chosen = value.filter((id): id is string => typeof id === 'string')
  const on = activitiesFrom(chosen, typeof known === 'number' ? known : undefined)
  // Nothing of what was chosen exists any more: the choice is gone, not "only the new ones".
  return ACTIVITIES.some((id) => chosen.includes(id)) ? on : ACTIVITIES
}

const count = (value: unknown): number => (typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : 0)

/** The dictionary words in review; an entry under an id that is not a dictionary word is dropped like an unreadable one. */
function readWords(value: unknown, dropped: DroppedPart[]): Progress['words'] {
  const read = readMap(value, StoredWordSchema, 'words', dropped)
  const bad = Object.keys(read).filter((id) => !isDictionaryId(id))
  if (bad.length === 0) return read
  dropped.push({ part: 'words', count: bad.length })
  return Object.fromEntries(Object.entries(read).filter(([id]) => isDictionaryId(id)))
}

/**
 * Reads one stored value as a progress. `fallbackPair` stands in for a missing pair (the row key knows
 * it). Returns `null` only when nothing at all can be made of it (not an object, or no usable pair).
 */
export function readProgress(raw: unknown, fallbackPair: string | null, now: Date, deviceZone: string = FALLBACK_ZONE): ReadProgress | null {
  if (!isRecord(raw)) return null
  const version = raw['schemaVersion']
  const legacy = version === undefined
  const source = legacy ? migrateV1(raw, deviceZone) : raw
  const dropped: DroppedPart[] = []
  if (typeof version === 'number' && version > PROGRESS_SCHEMA_VERSION) dropped.push({ part: 'newer-version', count: 1 })

  const rawPair = source['pair']
  const pair = typeof rawPair === 'string' && PairSchema.safeParse(rawPair).success ? rawPair : fallbackPair
  if (pair === null || !PairSchema.safeParse(pair).success) return null

  const updatedAt = source['updatedAt']
  const stored: Progress = {
    schemaVersion: PROGRESS_SCHEMA_VERSION,
    pair,
    level: readOr(LevelSchema.nullable(), source['level'], null, 'level', dropped),
    completed: readMap(source['completed'], LessonRecordSchema, 'completed', dropped),
    cards: readMap(source['cards'], StoredCardSchema, 'cards', dropped),
    days: normalizeDays(readDays(source['days'], dropped)),
    daily: normalizeDaily(readDaily(source['daily'], dropped)),
    mistakes: capMistakes(readMap(source['mistakes'], MistakeSchema, 'mistakes', dropped)),
    words: capWords(readWords(source['words'], dropped)),
    notes: capNotes(readMap(source['notes'], NoteSchema, 'notes', dropped)),
    stories: capStories(readMap(source['stories'], StoryRecordSchema, 'stories', dropped)),
    reminder: readOr(ReminderSchema, source['reminder'], DEFAULT_REMINDER, 'reminder', dropped),
    guessWords: readOr(GuessWordsSchema, source['guessWords'], DEFAULT_GUESS_WORDS, 'guessWords', dropped),
    reviewMinutes: readOr(ReviewMinutesSchema, source['reviewMinutes'], DEFAULT_REVIEW_MINUTES, 'reviewMinutes', dropped),
    reviewMinutesToday: readOr(ReviewTodaySchema, source['reviewMinutesToday'] ?? null, null, 'reviewMinutesToday', dropped),
    activities: readActivities(source['activities'], source['activitiesKnown'], dropped),
    activitiesKnown: ACTIVITIES.length,
    settingsRev: count(source['settingsRev']),
    rev: count(source['rev']),
    updatedAt: typeof updatedAt === 'string' && updatedAt.length > 0 ? updatedAt : now.toISOString(),
  }
  // Progress written against the ids of an older content version moves to the new ones, once.
  return { progress: applyIdMap(stored, idMapOf(pair)), dropped, migratedFrom: legacy ? 1 : null }
}

/** A short stable fingerprint of a value's JSON, to name a preserved raw copy (not a security hash). */
export function fingerprint(value: unknown): string {
  const text = JSON.stringify(value) ?? ''
  let h1 = 0x811c9dc5
  let h2 = 0x01000193
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0
    h2 = Math.imul(h2 + c, 0x85ebca6b) >>> 0
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}${text.length.toString(16)}`
}
