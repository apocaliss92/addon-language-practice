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
import { ACTIVITIES, LanguageSchema, LevelSchema, type ActivityId } from './content-schema.js'
import { mergeStories, StoriesProgressSchema } from './story-progress.js'
import { answerEntry, capMistakes, effectiveMistake, mergeMistakes, MistakesSchema } from './mistakes.js'
import { isDictionaryId } from './dictionary/ids.js'
import { MAX_REVIEW_WORDS, boundWords, changedAt, isLiveWord, unionWords, ReviewWordsSchema, wordCardOf, wordOfCard, type ReviewWord } from './dictionary/review-words.js'
import { mergeNotes, NoteSchema, withNote } from './notes.js'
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
export { ACTIVITIES, isActivity, type ActivityId } from './content/common.js'

/**
 * A set of activity ids in canonical order. An id this version does not know (a newer client wrote it)
 * is ignored, not an error; a set with nothing left is refused, because at least one must stay on.
 */
export const ActivitiesSchema = z
  .array(z.string())
  .transform((ids): readonly ActivityId[] => ACTIVITIES.filter((id) => ids.includes(id)))
  .refine((ids) => ids.length > 0, 'at least one activity must stay on')

/** The number of activities there were when a choice did not say so yet. */
const ACTIVITIES_BEFORE_COUNT = 6

/**
 * A choice of activities made when there were only `known` of them. It says nothing about the ones added since: those
 * stay as they are in `current` (all on when nobody chose yet), so a new activity reaches who had already chosen, and an
 * older app that saves its own list does not turn it off.
 */
export function activitiesFrom(chosen: readonly string[], known: number | undefined, current: readonly ActivityId[] = ACTIVITIES): readonly ActivityId[] {
  const seen = known ?? ACTIVITIES_BEFORE_COUNT
  return ACTIVITIES.filter((id, i) => (i < seen ? chosen : current).includes(id))
}

const validTime = (value: string): boolean => !Number.isNaN(Date.parse(value))

const CardShapeSchema = z.object({
  due: iso.refine(validTime, 'a date and time'),
  stability: z.number(),
  difficulty: z.number(),
  reps: z.number().int(),
  lapses: z.number().int(),
  lastReview: iso.refine(validTime, 'a date and time').nullable(),
  state: z.enum(['new', 'review', 'relearning']),
})

const MINUTE_MS = 60_000
const roundToMinute = (value: string): string => new Date(Math.round(Date.parse(value) / MINUTE_MS) * MINUTE_MS).toISOString()
const roundTo = (value: number, places: number): number => Math.round(value * 10 ** places) / 10 ** places

/**
 * The one precision a card is kept at, everywhere (phone, hub, wire): times to the minute, stability and
 * difficulty to two places. The compact stored form holds exactly this, so a card read back is the card that
 * was written and two copies never differ by a rounding. Idempotent.
 */
export function canonicalCard(card: z.infer<typeof CardShapeSchema>): z.infer<typeof CardShapeSchema> {
  return {
    ...card,
    due: roundToMinute(card.due),
    stability: roundTo(card.stability, 2),
    difficulty: roundTo(card.difficulty, 2),
    lastReview: card.lastReview === null ? null : roundToMinute(card.lastReview),
  }
}

export const StoredCardSchema = CardShapeSchema.transform(canonicalCard)
export type StoredCard = z.output<typeof StoredCardSchema>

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

/** The most devices one learner's day of review minutes keeps an entry for. */
export const MAX_REVIEW_DEVICES = 16

/**
 * The daily-review minutes of ONE local day (the latest one seen; older days are dropped), per device: each
 * device only ever raises its own entry, and two copies merge by the larger entry per device, so the merge
 * does not depend on order, a retry changes nothing and no additive operation is needed. What is shown is
 * the sum (`reviewMinutesOn`): two devices with 5 minutes each give 10.
 */
export const ReviewTodaySchema = z
  .object({
    day: DaySchema,
    byDevice: z.record(IdSchema, z.number().int().min(0).max(24 * 60)).refine((m) => Object.keys(m).length <= MAX_REVIEW_DEVICES, 'too many devices'),
  })
  .nullable()
export type ReviewToday = z.infer<typeof ReviewTodaySchema>

/** The review minutes done on `day`, over every device: what is stored counts only for its own day. */
export function reviewMinutesOn(progress: Pick<Progress, 'reviewMinutesToday'>, day: string): number {
  const today = progress.reviewMinutesToday
  return today === null || today.day !== day ? 0 : Object.values(today.byDevice).reduce((sum, minutes) => sum + minutes, 0)
}

/** Two copies of the daily-review minutes: the later day wins, the same day keeps the larger entry of each device. */
export function mergeReviewToday(a: ReviewToday, b: ReviewToday): ReviewToday {
  if (a === null) return b
  if (b === null) return a
  if (a.day !== b.day) return a.day > b.day ? a : b
  const byDevice: Record<string, number> = { ...a.byDevice }
  for (const [device, minutes] of Object.entries(b.byDevice)) byDevice[device] = Math.max(byDevice[device] ?? 0, minutes)
  const kept = Object.fromEntries(Object.entries(byDevice).toSorted(([x], [y]) => (x < y ? -1 : 1)).slice(0, MAX_REVIEW_DEVICES))
  return { day: a.day, byDevice: kept }
}

/** This device did `minutes` of daily review on `day` (its own running total for that day). */
export function recordReviewMinutes(progress: Progress, day: string, deviceId: string, minutes: number, now: Date): Progress {
  const mine = mergeReviewToday(progress.reviewMinutesToday, { day, byDevice: { [deviceId]: Math.min(minutes, 24 * 60) } })
  return { ...progress, reviewMinutesToday: mine, updatedAt: now.toISOString() }
}

/** How many words a reminder asks the learner to guess when none was chosen. */
export const DEFAULT_GUESS_WORDS = 3
export const MAX_GUESS_WORDS = 10
/** The words a reminder asks: 0 (a plain reminder) to `MAX_GUESS_WORDS`. */
export const GuessWordsSchema = z.number().int().min(0).max(MAX_GUESS_WORDS)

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

/** How one exercise ended, by its first attempt in the run. `skipped` is neither right nor wrong. */
export const OUTCOMES = ['right', 'wrong', 'ungraded', 'skipped'] as const
export const OutcomeSchema = z.enum(OUTCOMES)
export type LessonOutcome = z.infer<typeof OutcomeSchema>

/** When two copies disagree about one exercise: right beats wrong, any answer beats a skip. */
const OUTCOME_RANK: Readonly<Record<LessonOutcome, number>> = { skipped: 0, ungraded: 1, wrong: 2, right: 3 }

/**
 * What the learner has done in one lesson. `outcomes` holds, per exercise id of the current `run`, how
 * the first attempt ended; whether the run is complete is DERIVED from it against the lesson's exercise
 * ids (so half on one phone and half on another is a finished lesson). `best` is the best score of the
 * runs completed before this one (null when none had anything graded) and `finished` is true once any
 * earlier run was completed: a repeat never removes either. Of two copies the higher run wins, equal
 * runs merge their outcomes.
 */
const OutcomesSchema = z.record(IdSchema, OutcomeSchema).refine((o) => Object.keys(o).length <= MAX_LESSON_EXERCISES, 'too many exercises')

/** How many runs before the current one a record keeps whole. */
export const MAX_EARLIER_RUNS = 3

export const LessonRecordSchema = z.object({
  best: z.number().min(0).max(1).nullable(),
  at: iso,
  finished: z.boolean(),
  run: z.number().int().min(0),
  outcomes: OutcomesSchema,
  /** How many exercises the lesson had when this was written; with it a merge can tell that two halves of one run are a whole one. Absent in records written before it existed. */
  size: z.number().int().min(0).max(MAX_LESSON_EXERCISES).optional(),
  /**
   * The runs before `run`, newest first (at most `MAX_EARLIER_RUNS`). They are kept whole, not reduced to a
   * score: another device may still bring an answer for one of them, and a score cannot be corrected by a
   * late answer while the answers can. `best` only receives a run that falls out of this window.
   */
  earlier: z.array(z.object({ run: z.number().int().min(0), outcomes: OutcomesSchema })).max(3).optional(),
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
  /** Per exercise id, the last wrong answer and the right answers since (see `mistakes.ts`). Absent in documents an older app wrote. */
  mistakes: MistakesSchema.default({}),
  /** The dictionary words the learner put in review, by their dictionary id (see `dictionary/review-words.ts`). Absent in documents an older app wrote. */
  words: ReviewWordsSchema.default({}),
  /** The learner's own notes on their cards, by item id (see `notes.ts`). Absent in documents an older app wrote. */
  notes: z.record(IdSchema, NoteSchema).default({}),
  /** Per story id, the chapters read and the place reached (see `story-progress.ts`). Absent in documents an older app wrote. */
  stories: StoriesProgressSchema.default({}),
  reminder: ReminderSchema,
  /**
   * How many words the reminder asks the learner to guess (see `guessWordsOf`). It is a field of its own, not of
   * `reminder`: an app from before it saves the reminder whole, and would erase it there. Absent in documents an older app wrote.
   */
  guessWords: GuessWordsSchema.optional(),
  /** How long the daily review is. Lessons are not timed. */
  reviewMinutes: ReviewMinutesSchema,
  /** The minutes of daily review done on one local day; it holds for that day only (see `reviewMinutesOn`). */
  reviewMinutesToday: ReviewTodaySchema,
  /** The activities that go into the daily review. */
  activities: ActivitiesSchema,
  /** How many activities there were when they were chosen (see `activitiesFrom`). Absent in documents an older app wrote. */
  activitiesKnown: z.number().int().min(0).optional(),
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
    mistakes: {},
    words: {},
    notes: {},
    stories: {},
    reminder: DEFAULT_REMINDER,
    guessWords: DEFAULT_GUESS_WORDS,
    reviewMinutes: DEFAULT_REVIEW_MINUTES,
    reviewMinutesToday: null,
    activities: ACTIVITIES,
    activitiesKnown: ACTIVITIES.length,
    settingsRev: 0,
    rev: 0,
    updatedAt: now.toISOString(),
  }
}

/** Sorted, de-duplicated, cut to the newest `MAX_DAYS`: the same input set always gives the same list. */
export function normalizeDays(days: Iterable<string>): string[] {
  return [...new Set(days)].toSorted().slice(-MAX_DAYS)
}

/** Which entry of a day survives the cap last: a wrong answer, then everything else, then skips, ungraded answers and cards (a card's due date already moved). The mistakes list does not depend on it: it has its own value. */
function keepRank(id: string): number {
  if (id.startsWith('c/')) return 4
  const letter = /^([wrsu])\d+\//.exec(id)?.[1]
  return letter === 'w' ? 0 : letter === 's' ? 2 : letter === 'u' ? 3 : 1
}

type CutObserver = (day: string, cut: readonly string[]) => void
const cutObservers = new Set<CutObserver>()

/** Be told when the cap removed entries of a day, so a cut is never silent. Returns the function that stops listening. */
export function observeDailyCuts(observer: CutObserver): () => void {
  cutObservers.add(observer)
  return () => {
    cutObservers.delete(observer)
  }
}

/** The ids of one day, de-duplicated and cut to the cap: what goes first is ranked (`keepRank`), then by text, so two phones cut the same ids. Sorted as stored. */
function capDay(day: string, ids: readonly string[]): string[] {
  const unique = [...new Set(ids)]
  if (unique.length <= MAX_DAILY_BLOCKS) return unique.toSorted()
  const ranked = unique.toSorted((a, b) => keepRank(a) - keepRank(b) || (a < b ? -1 : a > b ? 1 : 0))
  const cut = ranked.slice(MAX_DAILY_BLOCKS)
  for (const observer of cutObservers) observer(day, cut)
  return ranked.slice(0, MAX_DAILY_BLOCKS).toSorted()
}

export function normalizeDaily(daily: Readonly<Record<string, readonly string[]>>): Progress['daily'] {
  const keep = Object.keys(daily).toSorted().slice(-MAX_DAILY_DAYS)
  const out: Record<string, string[]> = {}
  for (const day of keep) out[day] = capDay(day, daily[day] ?? [])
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

/** Today counts as a practised day. */
export function practised(progress: Progress, now: Date, zone: string): Progress {
  const today = dayKey(now, zone)
  if (progress.days.includes(today)) return progress
  return { ...progress, days: normalizeDays([...progress.days, today]) }
}

function stamped(progress: Progress, now: Date): Progress {
  return { ...progress, updatedAt: now.toISOString() }
}

function maxScore(a: number | null, b: number | null): number | null {
  if (a === null) return b
  if (b === null) return a
  return Math.max(a, b)
}

export function mergeOutcomes(into: Record<string, LessonOutcome>, from: Readonly<Record<string, LessonOutcome>>): void {
  for (const [id, outcome] of Object.entries(from)) {
    const have = into[id]
    if (have === undefined || OUTCOME_RANK[outcome] > OUTCOME_RANK[have]) into[id] = outcome
  }
}

function scoreOfOutcomes(outcomes: Readonly<Record<string, LessonOutcome>>): number | null {
  const values = Object.values(outcomes)
  const right = values.filter((o) => o === 'right').length
  const wrong = values.filter((o) => o === 'wrong').length
  return right + wrong === 0 ? null : right / (right + wrong)
}

const sortedOutcomes = (outcomes: Readonly<Record<string, LessonOutcome>>): Record<string, LessonOutcome> =>
  Object.fromEntries(Object.entries(outcomes).toSorted(([x], [y]) => (x < y ? -1 : 1)).slice(0, MAX_LESSON_EXERCISES))

/**
 * The smallest exercise count named for each run: a record's `size` is the count of the device that wrote it, and says
 * it for the run it holds and the runs it kept. The smallest, not the largest, so the answer does not depend on which
 * copy came first and a device that shows fewer exercises is not held to the count of one that shows more.
 */
function smallestSizePerRun(records: readonly LessonRecord[]): Map<number, number> {
  const sizes = new Map<number, number>()
  for (const record of records) {
    if (record.size === undefined || record.size <= 0) continue
    for (const run of [record.run, ...(record.earlier ?? []).map((e) => e.run)]) sizes.set(run, Math.min(sizes.get(run) ?? record.size, record.size))
  }
  return sizes
}

/**
 * Two records of one lesson. The facts are "run N, exercise E ended so": a set that only grows (per
 * exercise the higher of `OUTCOME_RANK` wins), so the result is the same whatever order, and however many
 * times, copies meet. The current run is the highest; the runs before it (up to `MAX_EARLIER_RUNS`) are
 * kept whole in `earlier` and the lesson's score is derived from them when read, so an answer that arrives
 * late for any of them is counted exactly. `finished` joins once a run below the current one is complete.
 * Limit, by design: a run more than `MAX_EARLIER_RUNS` behind the current one is reduced to its score in
 * `best`, and an answer that arrives for it after that is lost.
 */
export function mergeLessonRecords(a: LessonRecord, b: LessonRecord): LessonRecord {
  const runs = new Map<number, Record<string, LessonOutcome>>()
  const add = (run: number, outcomes: Readonly<Record<string, LessonOutcome>>): void => {
    const into = runs.get(run) ?? {}
    mergeOutcomes(into, outcomes)
    runs.set(run, into)
  }
  for (const record of [a, b]) {
    add(record.run, record.outcomes)
    for (const e of record.earlier ?? []) add(e.run, e.outcomes)
  }
  const top = Math.max(a.run, b.run)
  const size = Math.max(a.size ?? 0, b.size ?? 0)
  const runSizes = smallestSizePerRun([a, b])
  let best = maxScore(a.best, b.best)
  let finished = a.finished || b.finished
  const below = [...runs].filter(([run, outcomes]) => run < top && Object.keys(outcomes).length > 0).toSorted(([x], [y]) => y - x)
  below.forEach(([run, outcomes], i) => {
    // A run is whole when it reached the size of the device that wrote it: the smallest one named for it, so a phone that
    // shows fewer exercises can finish a run another phone, showing more, still sees as partial.
    const wanted = runSizes.get(run) ?? size
    const complete = wanted > 0 && Object.keys(outcomes).length >= wanted
    if (complete) finished = true
    if (complete && i >= MAX_EARLIER_RUNS) best = maxScore(best, scoreOfOutcomes(outcomes))
  })
  const earlier = below.slice(0, MAX_EARLIER_RUNS).map(([run, outcomes]) => ({ run, outcomes: sortedOutcomes(outcomes) }))
  return {
    best,
    at: a.at >= b.at ? a.at : b.at,
    finished,
    run: top,
    outcomes: sortedOutcomes(runs.get(top) ?? {}),
    ...(size > 0 ? { size } : {}),
    ...(earlier.length === 0 ? {} : { earlier }),
  }
}

function withRecord(progress: Progress, lessonId: string, fresh: LessonRecord): Progress {
  const previous = progress.completed[lessonId]
  const record = previous === undefined ? fresh : mergeLessonRecords(previous, fresh)
  return { ...progress, completed: { ...progress.completed, [lessonId]: record } }
}

/** Every exercise of the lesson has an outcome in the current run. */
export function runComplete(record: LessonRecord | undefined, exerciseIds: readonly string[]): boolean {
  return record !== undefined && exerciseIds.length > 0 && exerciseIds.every((id) => record.outcomes[id] !== undefined)
}

/** Right over (right + wrong) of the run's first attempts; null when nothing in it was graded. */
export function runScore(record: LessonRecord | undefined, exerciseIds: readonly string[]): number | null {
  if (record === undefined) return null
  const outcomes = exerciseIds.map((id) => record.outcomes[id])
  const right = outcomes.filter((o) => o === 'right').length
  const wrong = outcomes.filter((o) => o === 'wrong').length
  return right + wrong === 0 ? null : right / (right + wrong)
}

/**
 * The lesson's score: the best of the earlier runs and, once the current run is complete, this one.
 * Computed from the whole lesson, so a lesson done in two sittings is scored on all of it. Null when
 * nothing was ever graded (a lesson whose graded exercises were all skipped).
 */
export function lessonScoreOf(progress: Progress, lessonId: string, exerciseIds: readonly string[]): number | null {
  const record = progress.completed[lessonId]
  if (record === undefined) return null
  let best = record.best
  for (const run of record.earlier ?? []) {
    if (exerciseIds.length > 0 && exerciseIds.every((id) => run.outcomes[id] !== undefined)) best = maxScore(best, scoreOfOutcomes(Object.fromEntries(exerciseIds.flatMap((id) => (run.outcomes[id] === undefined ? [] : [[id, run.outcomes[id]]])))))
  }
  return runComplete(record, exerciseIds) ? maxScore(best, runScore(record, exerciseIds)) : best
}

/** Completed now, or in an earlier run. */
export function lessonFinished(progress: Progress, lessonId: string, exerciseIds: readonly string[]): boolean {
  const record = progress.completed[lessonId]
  return record !== undefined && (record.finished || runComplete(record, exerciseIds))
}

/** How many exercises of the current run have an outcome, for "3 of 8". */
export function exercisesDone(progress: Progress, lessonId: string, exerciseIds: readonly string[]): number {
  const record = progress.completed[lessonId]
  return record === undefined ? 0 : exerciseIds.filter((id) => record.outcomes[id] !== undefined).length
}

/**
 * One exercise of a lesson ended with `outcome` (its first attempt). Nothing else is stored: the lesson
 * is finished when every exercise has an outcome, and its score is computed from them.
 */
export function markExercise(progress: Progress, lessonId: string, exerciseId: string, outcome: LessonOutcome, now: Date, zone: string, exerciseIds: readonly string[], shown: string | null = null): Progress {
  return markRecord(recordAnswer(progress, exerciseId, outcome, shown, now, zone), lessonId, exerciseId, outcome, now, zone, exerciseIds)
}

function markRecord(progress: Progress, lessonId: string, exerciseId: string, outcome: LessonOutcome, now: Date, zone: string, exerciseIds: readonly string[]): Progress {
  const current = progress.completed[lessonId]
  const fresh: LessonRecord = { best: null, at: now.toISOString(), finished: false, run: current?.run ?? 0, outcomes: { [exerciseId]: outcome }, ...(exerciseIds.length > 0 ? { size: exerciseIds.length } : {}) }
  const merged = withRecord(progress, lessonId, fresh)
  return stamped(outcome === 'skipped' ? merged : practised(merged, now, zone), now)
}

/**
 * A graded answer (a lesson, Oggi or Ripasso) reaches the mistakes list here and nowhere else. `shown` is the
 * wrong answer as the learner saw it, when it is text worth showing again. Ungraded and skipped answers change nothing.
 * Call it BEFORE the answer is written to the lesson record, so an older answer is still readable as the state it replaces.
 */
export function recordAnswer(progress: Progress, exerciseId: string, outcome: LessonOutcome, shown: string | null, now: Date, zone: string): Progress {
  if (outcome !== 'right' && outcome !== 'wrong') return progress
  if (exerciseId.length > MAX_ID_LENGTH) return progress
  const entry = answerEntry(effectiveMistake(progress, exerciseId, null), outcome, shown, now, dayKey(now, zone))
  if (entry === null) return progress
  return stamped(practised({ ...progress, mistakes: capMistakes({ ...progress.mistakes, [exerciseId]: entry }) }, now, zone), now)
}

/**
 * The learner repeats a completed lesson: a new run from the first exercise. The completion and the best
 * score of the run that ended are folded into the record first, so a repeat can never lower or remove
 * either. A lesson that is not complete is left as it is (it resumes).
 */
export function startRepeat(progress: Progress, lessonId: string, exerciseIds: readonly string[], now: Date): Progress {
  const previous = progress.completed[lessonId]
  if (previous === undefined || !runComplete(previous, exerciseIds)) return progress
  const record = mergeLessonRecords(previous, { best: null, at: now.toISOString(), finished: true, run: previous.run + 1, outcomes: {}, ...(exerciseIds.length > 0 ? { size: exerciseIds.length } : {}) })
  return stamped({ ...progress, completed: { ...progress.completed, [lessonId]: record } }, now)
}

/**
 * A repeat that ended with exercises passed over is closed, so the lesson opens from its first exercise next time instead
 * of holding the learner to the ones left. The run is not whole, so it gives no score: the best result stays as it was.
 * A lesson never finished, or a run with no answer in it, is left as it is.
 */
export function closePassedRun(progress: Progress, lessonId: string, exerciseIds: readonly string[], now: Date): Progress {
  const previous = progress.completed[lessonId]
  if (previous === undefined || !previous.finished || Object.keys(previous.outcomes).length === 0 || runComplete(previous, exerciseIds)) return progress
  const record = mergeLessonRecords(previous, { best: null, at: now.toISOString(), finished: true, run: previous.run + 1, outcomes: {}, ...(exerciseIds.length > 0 ? { size: exerciseIds.length } : {}) })
  return stamped({ ...progress, completed: { ...progress.completed, [lessonId]: record } }, now)
}

export interface LessonShape {
  readonly id: string
  readonly exercises: readonly { readonly id: string }[]
}

/** Finished, and either unscored (everything graded was skipped: a skip never blocks completion) or scored at least `minScore`. */
export function lessonDone(progress: Progress, lesson: LessonShape, minScore: number = UNIT_PASS_SCORE): boolean {
  const ids = lesson.exercises.map((e) => e.id)
  const score = lessonScoreOf(progress, lesson.id, ids)
  return lessonFinished(progress, lesson.id, ids) && (score === null || score >= minScore)
}

export function unitDone(unit: { readonly lessons: readonly LessonShape[] }, progress: Progress, minScore: number = UNIT_PASS_SCORE): boolean {
  return unit.lessons.every((lesson) => lessonDone(progress, lesson, minScore))
}

/** Marks blocks of the daily review done for a local day. */
export function completeDailyBlocks(progress: Progress, day: string, blockIds: readonly string[], now: Date): Progress {
  const merged = normalizeDaily({ ...progress.daily, [day]: [...(progress.daily[day] ?? []), ...blockIds] })
  return stamped({ ...progress, daily: merged }, now)
}

export function toStored(card: FsrsCard): StoredCard {
  return canonicalCard({
    due: card.due.toISOString(),
    stability: card.stability,
    difficulty: card.difficulty,
    reps: card.reps,
    lapses: card.lapses,
    lastReview: card.lastReview === null ? null : card.lastReview.toISOString(),
    state: card.state,
  })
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

export type AddWordResult = { readonly ok: true; readonly progress: Progress } | { readonly ok: false; readonly reason: 'not-a-dictionary-word' | 'full' }

/** Whether the dictionary word `id` is in review as `term`. The term is part of the identity: an id that names another word in a later pack is not "already in review". */
export function isWordInReview(progress: Progress, id: string, term: string): boolean {
  const have = progress.words[id]
  return have !== undefined && isLiveWord(have) && have.term === term
}

/**
 * Puts a dictionary word in review: what its card shows is kept under the word's dictionary id, and the
 * word gets a card due now. A word already there is left as it is, with its card and history. A word that
 * was taken out comes back with the card it had; the bound counts the words in review, not the markers of
 * the removed ones.
 */
export function addDictionaryWord(progress: Progress, id: string, word: ReviewWord, now: Date): AddWordResult {
  if (!isDictionaryId(id)) return { ok: false, reason: 'not-a-dictionary-word' }
  const have = progress.words[id]
  if (have !== undefined && isLiveWord(have) && have.term === word.term) return { ok: true, progress }
  const live = Object.values(progress.words).filter(isLiveWord).length - (have !== undefined && isLiveWord(have) ? 1 : 0)
  if (live >= MAX_REVIEW_WORDS) return { ok: false, reason: 'full' }
  const withWord = { ...progress, words: { ...progress.words, [id]: { ...word, at: changedAt(have, now) } } }
  const withCard = addWords(withWord, [{ id: wordCardOf(id) }], now)
  return { ok: true, progress: stamped(withCard, now) }
}

/**
 * Takes a dictionary word out of review: a marker takes its place, dated after the word it replaces, so
 * no copy that still holds the word brings it back. The card is kept and hidden (`dueWordIds`). A word
 * that is not in review is left alone.
 */
export function removeDictionaryWord(progress: Progress, id: string, now: Date): Progress {
  const have = progress.words[id]
  if (have === undefined || !isLiveWord(have)) return progress
  const bounded = boundWords({ ...progress.words, [id]: { removed: true, at: changedAt(have, now) } }, progress.cards)
  return stamped({ ...progress, words: bounded.words, cards: bounded.cards }, now)
}

/** Writes the learner's note on an item's card (an empty text takes it away); null when there is no room for another note. */
export function writeNote(progress: Progress, itemId: string, typed: string, now: Date): Progress | null {
  const notes = withNote(progress.notes, itemId, typed, now)
  if (notes === null) return null
  return notes === progress.notes ? progress : stamped({ ...progress, notes }, now)
}

export function reviewWord(progress: Progress, wordId: string, rating: Rating, now: Date, zone: string): Progress {
  const stored = progress.cards[wordId]
  if (stored === undefined) return progress
  const next = toStored(reviewCard(fromStored(stored), rating, now))
  return stamped(practised({ ...progress, cards: { ...progress.cards, [wordId]: next } }, now, zone), now)
}

/** When a card would next be due if it were rated `rating` at `now`; null for a word with no card. Nothing is stored. */
export function dueAfter(progress: Progress, wordId: string, rating: Rating, now: Date): Date | null {
  const stored = progress.cards[wordId]
  return stored === undefined ? null : reviewCard(fromStored(stored), rating, now).due
}

/** Review entries were done on `day` (the ids are the daily-review markers): they are kept in `daily`, and that day counts as practised. */
export function completeReview(progress: Progress, day: string, markers: readonly string[], now: Date): Progress {
  const kept = completeDailyBlocks(progress, day, markers, now)
  return progress.days.includes(day) ? kept : { ...kept, days: normalizeDays([...kept.days, day]) }
}

/** Whether a card can be shown: a card of a dictionary word needs its word in review (not removed, not cut from the list). */
export function isCardShown(progress: Progress, cardId: string): boolean {
  const wordId = wordOfCard(cardId)
  if (wordId === null) return true
  const word = progress.words[wordId]
  return word !== undefined && isLiveWord(word)
}

/** The cards to study now, most overdue first. A card of a dictionary word that is out of review is not offered. */
export function dueWordIds(progress: Progress, now: Date): readonly string[] {
  return Object.entries(progress.cards)
    .filter(([id, card]) => Date.parse(card.due) <= now.getTime() && isCardShown(progress, id))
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

/** The words a reminder asks: what the learner chose, or `DEFAULT_GUESS_WORDS` for a document that does not say. */
export function guessWordsOf(progress: Pick<Progress, 'guessWords'>): number {
  return progress.guessWords ?? DEFAULT_GUESS_WORDS
}

/** Sets how many words the reminder asks, held to 0..`MAX_GUESS_WORDS`. */
export function setGuessWords(progress: Progress, count: number, now: Date): Progress {
  const guessWords = Math.min(MAX_GUESS_WORDS, Math.max(0, Math.trunc(count)))
  return stamped({ ...progress, guessWords }, now)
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
  return JSON.stringify([progress.level, progress.reminder, progress.reviewMinutes, progress.activities, progress.guessWords ?? null])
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
  const bounded = boundWords(unionWords(a.words, b.words), cards)
  // A copy that does not say how many words to guess (an older app wrote it) says nothing about it: the other copy's value stands.
  const guessWords = settings.guessWords ?? (settings === a ? b : a).guessWords
  return {
    schemaVersion: PROGRESS_SCHEMA_VERSION,
    pair: a.pair,
    level: settings.level,
    completed,
    cards: bounded.cards,
    days: normalizeDays([...a.days, ...b.days]),
    daily: normalizeDaily(daily),
    mistakes: mergeMistakes(a.mistakes, b.mistakes),
    words: bounded.words,
    notes: mergeNotes(a.notes, b.notes),
    stories: mergeStories(a.stories, b.stories),
    reminder: settings.reminder,
    ...(guessWords === undefined ? {} : { guessWords }),
    reviewMinutes: settings.reviewMinutes,
    reviewMinutesToday: mergeReviewToday(a.reviewMinutesToday, b.reviewMinutesToday),
    activities: settings.activities,
    activitiesKnown: ACTIVITIES.length,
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
