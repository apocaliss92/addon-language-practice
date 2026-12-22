/**
 * One learner's progress for one language pair, as plain JSON (schema version 2): the level, the
 * lessons and the exercises done in them, the review cards, the days practised, the daily-review blocks done and
 * the settings. Every function is pure (the caller passes `now` and the time zone), so the same code
 * runs on the phone, on the hub (the reminder tick) and in the specs.
 *
 * Every collection merges by a rule that is commutative, associative and idempotent (union of days,
 * of the exercises done in a lesson and of daily blocks; best score; the later review of a card), so two devices that
 * saw the same changes in any order hold the same document. The settings are the one value that has
 * to be chosen, not merged: the hub's own revision (`settingsRev`) decides, never a phone's clock.
 */
import { z } from 'zod'
import { newCard, reviewCard, type CardState, type FsrsCard, type Rating } from './fsrs.js'
import { LanguageSchema, LevelSchema } from './content-schema.js'
import { dayKey, FALLBACK_ZONE, isTimeZone, localTime } from './time-zone.js'

export { dayKey } from './time-zone.js'

const iso = z.string().min(1)

export const PROGRESS_SCHEMA_VERSION = 2
/** The daily review is timed; lessons are not. */
export const DEFAULT_REVIEW_MINUTES = 10
/** Bounds that keep a document from growing with the years. */
export const MAX_DAYS = 1000
export const MAX_DAILY_DAYS = 60
export const MAX_DAILY_BLOCKS = 50
export const MAX_ID_LENGTH = 100
export const MAX_LESSON_EXERCISES = 200

/** What the learner can put into the daily mix and the reviews. */
export const ACTIVITIES = ['cards', 'listening', 'writing', 'speaking', 'idioms', 'lesson', 'reading'] as const
export type ActivityId = (typeof ACTIVITIES)[number]

export function isActivity(value: string): value is ActivityId {
  return ACTIVITIES.some((id) => id === value)
}

/**
 * A set of activity ids in canonical order. An id this version does not know (a newer client wrote it)
 * is ignored, not an error; a set with nothing left is refused, because at least one must stay on.
 */
export const ActivitiesSchema = z
  .array(z.string())
  .transform((ids): readonly ActivityId[] => ACTIVITIES.filter((id) => ids.includes(id)))
  .refine((ids) => ids.length > 0, 'at least one activity must stay on')

export const StoredCardSchema = z.object({
  due: iso,
  stability: z.number(),
  difficulty: z.number(),
  reps: z.number().int(),
  lapses: z.number().int(),
  lastReview: iso.nullable(),
  state: z.enum(['new', 'review', 'relearning']),
})
export type StoredCard = z.infer<typeof StoredCardSchema>

/** `<from>-<to>`, two supported languages: the one shape a pair can have, so it is safe in a path and in a row key. */
export const PairSchema = z.string().refine((pair) => {
  const [from, to, extra] = pair.split('-')
  return extra === undefined && LanguageSchema.safeParse(from).success && LanguageSchema.safeParse(to).success
}, 'a pair is <from>-<to>')

export const DaySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
export const IdSchema = z.string().min(1).max(MAX_ID_LENGTH)
export const TimeZoneSchema = z.string().refine(isTimeZone, 'an IANA time-zone name')
export const ReviewMinutesSchema = z.union([z.literal(5), z.literal(10), z.literal(15)])
export type ReviewMinutes = z.infer<typeof ReviewMinutesSchema>

export const ReminderSchema = z.object({
  enabled: z.boolean(),
  /** Local time, `HH:MM`. */
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  /** Local weekdays, 0 = Sunday. */
  days: z.array(z.number().int().min(0).max(6)),
  /** The IANA zone the phone is in (`Europe/Rome`), sent by the phone: the hub has no idea where the person is. */
  timeZone: TimeZoneSchema,
  /** The language the learner's app speaks (`it`, `en`), so the reminder text matches it. Absent reads as English. */
  locale: z.string().regex(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$/).optional(),
})
export type Reminder = z.infer<typeof ReminderSchema>

/**
 * What the learner has done in one lesson. `done` holds the ids of the exercises finished in the current
 * `run`, so a lesson left half-way resumes at the next one; `finished` is sticky (a repeat never undoes
 * it) and `score` is the best ever (a repeat never lowers it). A repeat starts a new `run` with nothing
 * done; of two copies the higher run wins and equal runs union their `done`.
 */
export const LessonRecordSchema = z.object({
  score: z.number().min(0).max(1),
  at: iso,
  finished: z.boolean(),
  run: z.number().int().min(0),
  done: z.array(IdSchema).max(MAX_LESSON_EXERCISES),
  /** Exercises the learner skipped (could not speak or listen): neither right nor wrong, and they do not block the lesson. */
  skipped: z.array(IdSchema).max(MAX_LESSON_EXERCISES).default([]),
})
export type LessonRecord = z.infer<typeof LessonRecordSchema>

export const ProgressSchema = z.object({
  schemaVersion: z.literal(PROGRESS_SCHEMA_VERSION),
  /** The language pair, `<from>-<to>`. */
  pair: PairSchema,
  level: LevelSchema.nullable(),
  completed: z.record(IdSchema, LessonRecordSchema),
  cards: z.record(IdSchema, StoredCardSchema),
  /** The local days the learner practised, oldest first, at most `MAX_DAYS`. The streak is derived from it. */
  days: z.array(DaySchema).max(MAX_DAYS),
  /** Per local day, the ids of the blocks of the daily review that were completed. */
  daily: z.record(DaySchema, z.array(IdSchema).max(MAX_DAILY_BLOCKS)),
  reminder: ReminderSchema,
  /** How long the daily review is. Lessons are not timed. */
  reviewMinutes: ReviewMinutesSchema,
  /** The activities that go into the daily review. */
  activities: ActivitiesSchema,
  /** Counted by the hub each time it accepts a settings change; the higher one wins a merge. */
  settingsRev: z.number().int().min(0),
  /** Counted by the hub each time it accepts a batch of changes; a phone asks "anything newer than this?". */
  rev: z.number().int().min(0),
  updatedAt: iso,
})
export type Progress = z.infer<typeof ProgressSchema>

export const DEFAULT_REMINDER: Reminder = { enabled: false, time: '19:00', days: [1, 2, 3, 4, 5], timeZone: FALLBACK_ZONE }

/** A unit counts as done when each of its lessons scored at least this much. */
export const UNIT_PASS_SCORE = 0.7

export function emptyProgress(pair: string, now: Date): Progress {
  return {
    schemaVersion: PROGRESS_SCHEMA_VERSION,
    pair,
    level: null,
    completed: {},
    cards: {},
    days: [],
    daily: {},
    reminder: DEFAULT_REMINDER,
    reviewMinutes: DEFAULT_REVIEW_MINUTES,
    activities: ACTIVITIES,
    settingsRev: 0,
    rev: 0,
    updatedAt: now.toISOString(),
  }
}

/** Sorted, de-duplicated, cut to the newest `MAX_DAYS`: the same input set always gives the same list. */
export function normalizeDays(days: Iterable<string>): string[] {
  return [...new Set(days)].toSorted().slice(-MAX_DAYS)
}

export function normalizeDaily(daily: Readonly<Record<string, readonly string[]>>): Progress['daily'] {
  const keep = Object.keys(daily).toSorted().slice(-MAX_DAILY_DAYS)
  const out: Record<string, string[]> = {}
  for (const day of keep) out[day] = [...new Set(daily[day] ?? [])].toSorted().slice(0, MAX_DAILY_BLOCKS)
  return out
}

function keyOfDay(n: number): string {
  return new Date(n * 86_400_000).toISOString().slice(0, 10)
}

function dayNumber(key: string): number {
  return Math.floor(Date.parse(`${key}T00:00:00.000Z`) / 86_400_000)
}

/**
 * The current streak: the run of consecutive practised days that ends today, or yesterday (a streak is
 * not lost until a whole day has passed without practice). Counted from the set of days, so two devices
 * that each saw only some of them still agree once merged.
 */
export function streakOf(days: readonly string[], today: string): number {
  const set = new Set(days)
  let cursor = dayNumber(today)
  if (!set.has(keyOfDay(cursor))) cursor -= 1
  let count = 0
  while (set.has(keyOfDay(cursor))) {
    count += 1
    cursor -= 1
  }
  return count
}

export function currentStreak(progress: Progress, now: Date, zone: string): number {
  return streakOf(progress.days, dayKey(now, zone))
}

export function practisedOn(progress: Progress, day: string): boolean {
  return progress.days.includes(day)
}

function practised(progress: Progress, now: Date, zone: string): Progress {
  const today = dayKey(now, zone)
  if (progress.days.includes(today)) return progress
  return { ...progress, days: normalizeDays([...progress.days, today]) }
}

function stamped(progress: Progress, now: Date): Progress {
  return { ...progress, updatedAt: now.toISOString() }
}

/** Two records of one lesson: the best score, `finished` if either is, and the exercises of the later run. */
export function mergeLessonRecords(a: LessonRecord, b: LessonRecord): LessonRecord {
  const winner = b.score > a.score || (b.score === a.score && b.at > a.at) ? b : a
  const run = Math.max(a.run, b.run)
  const done = [...(a.run === run ? a.done : []), ...(b.run === run ? b.done : [])]
  const skipped = [...(a.run === run ? a.skipped : []), ...(b.run === run ? b.skipped : [])]
  return {
    score: winner.score,
    at: winner.at,
    finished: a.finished || b.finished,
    run,
    done: [...new Set(done)].toSorted().slice(0, MAX_LESSON_EXERCISES),
    skipped: [...new Set(skipped)].toSorted().slice(0, MAX_LESSON_EXERCISES),
  }
}

function withRecord(progress: Progress, lessonId: string, fresh: LessonRecord): Progress {
  const previous = progress.completed[lessonId]
  const record = previous === undefined ? fresh : mergeLessonRecords(previous, fresh)
  return { ...progress, completed: { ...progress.completed, [lessonId]: record } }
}

/**
 * One exercise of a lesson was done. `exerciseIds` is the whole lesson: when every one is done the lesson
 * is finished. `score` is the learner's score for the lesson so far; the best one is kept.
 */
export function markExerciseDone(
  progress: Progress,
  lessonId: string,
  exerciseId: string,
  exerciseIds: readonly string[],
  score: number,
  now: Date,
  zone: string,
): Progress {
  return settleExercise(progress, lessonId, exerciseId, 'done', exerciseIds, score, now, zone)
}

/**
 * One exercise was skipped (the learner cannot speak or listen right now). It is stored apart from `done`,
 * it counts for finishing the lesson and for nothing else: not a score, not a practised day, not a review word.
 */
export function markExerciseSkipped(
  progress: Progress,
  lessonId: string,
  exerciseId: string,
  exerciseIds: readonly string[],
  now: Date,
  zone: string,
): Progress {
  return settleExercise(progress, lessonId, exerciseId, 'skipped', exerciseIds, 0, now, zone)
}

function settleExercise(
  progress: Progress,
  lessonId: string,
  exerciseId: string,
  bucket: 'done' | 'skipped',
  exerciseIds: readonly string[],
  score: number,
  now: Date,
  zone: string,
): Progress {
  const current = progress.completed[lessonId]
  const run = current?.run ?? 0
  const done = new Set(current !== undefined && current.run === run ? current.done : [])
  const skipped = new Set(current !== undefined && current.run === run ? current.skipped : [])
  if (bucket === 'done') done.add(exerciseId)
  else skipped.add(exerciseId)
  const all = exerciseIds.every((id) => done.has(id) || skipped.has(id))
  const fresh: LessonRecord = { score, at: now.toISOString(), finished: all, run, done: [...done], skipped: [...skipped] }
  const merged = withRecord(progress, lessonId, fresh)
  return stamped(bucket === 'done' ? practised(merged, now, zone) : merged, now)
}

/** The whole lesson was finished in one go. */
export function completeLesson(progress: Progress, lessonId: string, score: number, now: Date, zone: string): Progress {
  const run = progress.completed[lessonId]?.run ?? 0
  const fresh: LessonRecord = { score, at: now.toISOString(), finished: true, run, done: [], skipped: [] }
  return stamped(practised(withRecord(progress, lessonId, fresh), now, zone), now)
}

/**
 * The learner repeats a lesson: it starts again from the first exercise. What was finished stays
 * finished and the best score stays, so a repeat can never lower either.
 */
export function startRepeat(progress: Progress, lessonId: string, now: Date): Progress {
  const previous = progress.completed[lessonId]
  if (previous === undefined) return progress
  const record: LessonRecord = { ...previous, run: previous.run + 1, done: [], skipped: [] }
  return stamped({ ...progress, completed: { ...progress.completed, [lessonId]: record } }, now)
}

/** The index of the exercise to resume at, or `null` when every exercise of the current run is done. */
export function resumeIndex(progress: Progress, lessonId: string, exerciseIds: readonly string[]): number | null {
  const record = progress.completed[lessonId]
  const passed = [...(record?.done ?? []), ...(record?.skipped ?? [])]
  const at = exerciseIds.findIndex((id) => !passed.includes(id))
  return at === -1 ? null : at
}

export function lessonDone(progress: Progress, lessonId: string, minScore: number = UNIT_PASS_SCORE): boolean {
  const record = progress.completed[lessonId]
  return record !== undefined && record.finished && record.score >= minScore
}

export function unitDone(
  unit: { readonly lessons: readonly { readonly id: string }[] },
  progress: Progress,
  minScore: number = UNIT_PASS_SCORE,
): boolean {
  return unit.lessons.every((lesson) => lessonDone(progress, lesson.id, minScore))
}

/** Marks blocks of the daily review done for a local day. */
export function completeDailyBlocks(progress: Progress, day: string, blockIds: readonly string[], now: Date): Progress {
  const merged = normalizeDaily({ ...progress.daily, [day]: [...(progress.daily[day] ?? []), ...blockIds] })
  return stamped({ ...progress, daily: merged }, now)
}

export function toStored(card: FsrsCard): StoredCard {
  return {
    due: card.due.toISOString(),
    stability: card.stability,
    difficulty: card.difficulty,
    reps: card.reps,
    lapses: card.lapses,
    lastReview: card.lastReview === null ? null : card.lastReview.toISOString(),
    state: card.state,
  }
}

function fromStored(card: StoredCard): FsrsCard {
  const state: CardState = card.state
  return {
    due: new Date(card.due),
    stability: card.stability,
    difficulty: card.difficulty,
    reps: card.reps,
    lapses: card.lapses,
    lastReview: card.lastReview === null ? null : new Date(card.lastReview),
    state,
  }
}

/** Words that have no card yet become new cards, due now; existing cards are left as they are. */
export function addWords(progress: Progress, words: readonly { readonly id: string }[], now: Date): Progress {
  const fresh: Record<string, StoredCard> = {}
  for (const word of words) {
    if (progress.cards[word.id] === undefined) fresh[word.id] = toStored(newCard(now))
  }
  if (Object.keys(fresh).length === 0) return progress
  return stamped({ ...progress, cards: { ...progress.cards, ...fresh } }, now)
}

export function reviewWord(progress: Progress, wordId: string, rating: Rating, now: Date, zone: string): Progress {
  const stored = progress.cards[wordId]
  if (stored === undefined) return progress
  const next = toStored(reviewCard(fromStored(stored), rating, now))
  return stamped(practised({ ...progress, cards: { ...progress.cards, [wordId]: next } }, now, zone), now)
}

/** The cards to study now, most overdue first. */
export function dueWordIds(progress: Progress, now: Date): readonly string[] {
  return Object.entries(progress.cards)
    .filter(([, card]) => Date.parse(card.due) <= now.getTime())
    .toSorted(([, a], [, b]) => Date.parse(a.due) - Date.parse(b.due))
    .map(([id]) => id)
}

export function dueCount(progress: Progress, now: Date): number {
  return dueWordIds(progress, now).length
}

export function setLevel(progress: Progress, level: Progress['level'], now: Date): Progress {
  return stamped({ ...progress, level }, now)
}

export function setReminder(progress: Progress, reminder: Reminder, now: Date): Progress {
  return stamped({ ...progress, reminder }, now)
}

export function setReviewMinutes(progress: Progress, minutes: ReviewMinutes, now: Date): Progress {
  return stamped({ ...progress, reviewMinutes: minutes }, now)
}

/** Turns activities on or off; refuses (returns the input) a set that would leave none on. */
export function setActivities(progress: Progress, activities: readonly string[], now: Date): Progress {
  const parsed = ActivitiesSchema.safeParse(activities)
  return parsed.success ? stamped({ ...progress, activities: parsed.data }, now) : progress
}

/** The later review of a card wins; a card never reviewed loses to one that was. */
export function laterCard(a: StoredCard, b: StoredCard): StoredCard {
  const at = a.lastReview === null ? -1 : Date.parse(a.lastReview)
  const bt = b.lastReview === null ? -1 : Date.parse(b.lastReview)
  if (at !== bt) return at > bt ? a : b
  return JSON.stringify(a) >= JSON.stringify(b) ? a : b
}

function settingsKey(progress: Progress): string {
  return JSON.stringify([progress.level, progress.reminder, progress.reviewMinutes, progress.activities])
}

/**
 * Two copies of one learner's progress become one. Data merges by union / best / latest; the settings
 * (level, reminder, review length, activities) come from the copy with the higher hub revision, and a
 * tie is broken by their content, never by `updatedAt`: a phone with a wrong clock cannot win. The
 * result is the same whichever copy is passed first.
 */
export function mergeProgress(a: Progress, b: Progress): Progress {
  const cards: Record<string, StoredCard> = {}
  for (const id of new Set([...Object.keys(a.cards), ...Object.keys(b.cards)])) {
    const ca = a.cards[id]
    const cb = b.cards[id]
    const picked = ca !== undefined && cb !== undefined ? laterCard(ca, cb) : (ca ?? cb)
    if (picked !== undefined) cards[id] = picked
  }
  const completed: Progress['completed'] = {}
  for (const id of new Set([...Object.keys(a.completed), ...Object.keys(b.completed)])) {
    const ra = a.completed[id]
    const rb = b.completed[id]
    const picked = ra !== undefined && rb !== undefined ? mergeLessonRecords(ra, rb) : (ra ?? rb)
    if (picked !== undefined) completed[id] = picked
  }
  const daily: Record<string, readonly string[]> = {}
  for (const day of new Set([...Object.keys(a.daily), ...Object.keys(b.daily)])) {
    daily[day] = [...(a.daily[day] ?? []), ...(b.daily[day] ?? [])]
  }
  const settings = a.settingsRev !== b.settingsRev ? (a.settingsRev > b.settingsRev ? a : b) : settingsKey(a) >= settingsKey(b) ? a : b
  return {
    schemaVersion: PROGRESS_SCHEMA_VERSION,
    pair: a.pair,
    level: settings.level,
    completed,
    cards,
    days: normalizeDays([...a.days, ...b.days]),
    daily: normalizeDaily(daily),
    reminder: settings.reminder,
    reviewMinutes: settings.reviewMinutes,
    activities: settings.activities,
    settingsRev: Math.max(a.settingsRev, b.settingsRev),
    rev: Math.max(a.rev, b.rev),
    updatedAt: a.updatedAt >= b.updatedAt ? a.updatedAt : b.updatedAt,
  }
}

/**
 * Whether the reminder is due now: reminders on, today is a picked weekday in the learner's zone, the
 * picked local time has passed, the learner has not practised today, and it was not already sent today.
 * `lastSentDay` is the local day of the last reminder sent (the hub keeps it).
 */
export function shouldRemind(now: Date, progress: Progress, lastSentDay: string | null): boolean {
  const { reminder } = progress
  if (!reminder.enabled) return false
  const local = localTime(now, reminder.timeZone)
  if (!reminder.days.includes(local.weekday)) return false
  const [hh, mm] = reminder.time.split(':')
  if (local.minutes < Number(hh) * 60 + Number(mm)) return false
  if (practisedOn(progress, local.day)) return false
  return lastSentDay !== local.day
}
