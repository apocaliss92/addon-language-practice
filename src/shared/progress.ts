/**
 * One learner's progress for one language pair, as plain JSON: the level, the lessons done, the
 * review cards, the streak and the reminder settings. Every function is pure (the caller passes
 * `now` and the UTC offset), so the same code runs on the phone (offline queue), on the hub (the
 * reminder tick) and in the specs. Two copies of a progress (phone and hub) merge without losing
 * a review: `mergeProgress`.
 */
import { z } from 'zod'
import { newCard, reviewCard, type CardState, type FsrsCard, type Rating } from './fsrs.js'
import { LanguageSchema, LevelSchema } from './content-schema.js'

const iso = z.string().min(1)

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

export const ReminderSchema = z.object({
  enabled: z.boolean(),
  /** Local time, `HH:MM`. */
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  /** Local weekdays, 0 = Sunday. */
  days: z.array(z.number().int().min(0).max(6)),
  /** Minutes east of UTC, sent by the phone (the hub has no idea where the person is). */
  utcOffsetMin: z.number().int().min(-840).max(840),
  /** The language the learner's app speaks (`it`, `en`), so the reminder text matches it. Absent reads as English. */
  locale: z.string().regex(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$/).optional(),
})
export type Reminder = z.infer<typeof ReminderSchema>

export const ProgressSchema = z.object({
  /** The language pair, `<from>-<to>`. */
  pair: PairSchema,
  level: LevelSchema.nullable(),
  completed: z.record(z.string(), z.object({ score: z.number().min(0).max(1), at: iso })),
  cards: z.record(z.string(), StoredCardSchema),
  streak: z.object({ count: z.number().int().min(0), lastDay: z.string().nullable() }),
  reminder: ReminderSchema,
  updatedAt: iso,
})
export type Progress = z.infer<typeof ProgressSchema>

export const DEFAULT_REMINDER: Reminder = { enabled: false, time: '19:00', days: [1, 2, 3, 4, 5], utcOffsetMin: 0 }

/** A unit counts as done when each of its lessons scored at least this much. */
export const UNIT_PASS_SCORE = 0.7

export function emptyProgress(pair: string, now: Date): Progress {
  return {
    pair,
    level: null,
    completed: {},
    cards: {},
    streak: { count: 0, lastDay: null },
    reminder: DEFAULT_REMINDER,
    updatedAt: now.toISOString(),
  }
}

/** The local calendar day, `YYYY-MM-DD`, for a UTC offset in minutes. */
export function dayKey(now: Date, utcOffsetMin: number): string {
  return new Date(now.getTime() + utcOffsetMin * 60_000).toISOString().slice(0, 10)
}

function dayNumber(key: string): number {
  return Math.floor(Date.parse(`${key}T00:00:00.000Z`) / 86_400_000)
}

function practised(progress: Progress, now: Date, utcOffsetMin: number): Progress {
  const today = dayKey(now, utcOffsetMin)
  const { lastDay, count } = progress.streak
  if (lastDay !== null && dayNumber(lastDay) >= dayNumber(today)) return progress
  const next = lastDay !== null && dayNumber(today) - dayNumber(lastDay) === 1 ? count + 1 : 1
  return { ...progress, streak: { count: next, lastDay: today } }
}

function stamped(progress: Progress, now: Date): Progress {
  return { ...progress, updatedAt: now.toISOString() }
}

export function completeLesson(progress: Progress, lessonId: string, score: number, now: Date, utcOffsetMin: number): Progress {
  const previous = progress.completed[lessonId]
  const best = previous === undefined || score > previous.score ? { score, at: now.toISOString() } : previous
  return stamped(practised({ ...progress, completed: { ...progress.completed, [lessonId]: best } }, now, utcOffsetMin), now)
}

export function unitDone(
  unit: { readonly lessons: readonly { readonly id: string }[] },
  progress: Progress,
  minScore: number = UNIT_PASS_SCORE,
): boolean {
  return unit.lessons.every((lesson) => (progress.completed[lesson.id]?.score ?? 0) >= minScore)
}

function toStored(card: FsrsCard): StoredCard {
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

export function reviewWord(progress: Progress, wordId: string, rating: Rating, now: Date, utcOffsetMin: number): Progress {
  const stored = progress.cards[wordId]
  if (stored === undefined) return progress
  const next = toStored(reviewCard(fromStored(stored), rating, now))
  return stamped(practised({ ...progress, cards: { ...progress.cards, [wordId]: next } }, now, utcOffsetMin), now)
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

function laterCard(a: StoredCard, b: StoredCard): StoredCard {
  const at = a.lastReview === null ? -1 : Date.parse(a.lastReview)
  const bt = b.lastReview === null ? -1 : Date.parse(b.lastReview)
  return at >= bt ? a : b
}

/**
 * Two copies of one learner's progress (the phone's offline queue and the hub's) become one: the
 * later review of each card, the best score of each lesson, the better streak; level and reminder
 * come from the copy written last.
 */
export function mergeProgress(a: Progress, b: Progress): Progress {
  const newest = Date.parse(a.updatedAt) >= Date.parse(b.updatedAt) ? a : b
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
    const picked = ra !== undefined && rb !== undefined ? (rb.score > ra.score ? rb : ra) : (ra ?? rb)
    if (picked !== undefined) completed[id] = picked
  }
  const streak = pickStreak(a.streak, b.streak)
  return {
    pair: newest.pair,
    level: newest.level,
    completed,
    cards,
    streak,
    reminder: newest.reminder,
    updatedAt: newest.updatedAt,
  }
}

function pickStreak(a: Progress['streak'], b: Progress['streak']): Progress['streak'] {
  if (a.lastDay === null) return b
  if (b.lastDay === null) return a
  if (a.lastDay !== b.lastDay) return a.lastDay > b.lastDay ? a : b
  return a.count >= b.count ? a : b
}

/**
 * Whether the reminder is due now: reminders on, today is a picked weekday, the picked local time
 * has passed, the learner has not practised today, and it was not already sent today.
 * `lastSentDay` is the local day of the last reminder sent (the hub keeps it).
 */
export function shouldRemind(now: Date, progress: Progress, lastSentDay: string | null): boolean {
  const { reminder } = progress
  if (!reminder.enabled) return false
  const local = new Date(now.getTime() + reminder.utcOffsetMin * 60_000)
  if (!reminder.days.includes(local.getUTCDay())) return false
  const minutes = local.getUTCHours() * 60 + local.getUTCMinutes()
  const [hh, mm] = reminder.time.split(':')
  if (minutes < Number(hh) * 60 + Number(mm)) return false
  const today = dayKey(now, reminder.utcOffsetMin)
  if (progress.streak.lastDay === today) return false
  return lastSentDay !== today
}
