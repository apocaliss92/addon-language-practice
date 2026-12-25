/**
 * What the hub remembers about the study reminders it raised, in two collections of the addon:
 *
 * - `reminder-raised`, one row per (learner, reminder): which question was about which card, so an answer that
 *   comes back names a step and nothing else, and whether the learner asked for it again later;
 * - `reminder-postponed`, one row per learner: when to send it again.
 *
 * Nothing of this is held in memory: an answer that arrives after a restart finds everything here.
 */
import { z } from 'zod'
import { DaySchema, type Progress } from '../shared/progress.js'
import { localTime } from '../shared/time-zone.js'
import type { StoreDoor } from './progress-store.js'

export const RAISED_COLLECTION = 'language-practice:reminder-raised'
export const POSTPONED_COLLECTION = 'language-practice:reminder-postponed'
/** A collection keyed by one column gets an engine-assigned row id: the constant scope beside the user keeps the caller's key. */
const POSTPONE_SCOPE = 'postpone'
/** A reminder's row is kept this many local days: an answer to an older one is not expected. */
export const RAISED_KEPT_DAYS = 3
/** "Tomorrow morning" is not before this local time, and the night before it ends here (`reminderDay`). */
export const MORNING_MINUTES = 8 * 60
export const HOUR_MS = 3_600_000
const PAGE = 500

const RaisedStepSchema = z.object({
  step: z.string().min(1),
  kind: z.enum(['word', 'sentence']),
  cardId: z.string().min(1),
  lessonId: z.string().min(1).optional(),
  /** What was shown, whole: a raise that has to be repeated asks exactly the same. */
  subject: z.string().min(1),
  choices: z.array(z.object({ id: z.string().min(1), text: z.string() })),
  /** The id of the right choice. */
  correct: z.string().min(1),
  reveal: z.string().optional(),
  /** The answer that was applied to this step. */
  applied: z.string().min(1).optional(),
})
export type RaisedStep = z.infer<typeof RaisedStepSchema>

const PostponedSchema = z.object({ choice: z.enum(['h1', 'tm']), answerId: z.string().min(1), at: z.number().int() })
export type Postponed = z.infer<typeof PostponedSchema>

const RaisedRowSchema = z.object({
  userId: z.string().min(1),
  occurrenceKey: z.string().min(1),
  pair: z.string().min(1),
  /** The learner's day it is the reminder of (`dayOfPostponed`), not always the one it was raised on. */
  day: DaySchema,
  raisedAt: z.string().min(1),
  /** 0 for the day's reminder, one more each time it is sent again. */
  seq: z.number().int().min(0),
  steps: z.array(RaisedStepSchema),
  postponed: PostponedSchema.nullable(),
})
export type RaisedRow = z.infer<typeof RaisedRowSchema>

const postponementBase = {
  userId: z.string().min(1),
  seq: z.number().int().min(0),
  pair: z.string().min(1),
  /** The key of the reminder that was tapped: the key of the one sent again is made from it. */
  tappedKey: z.string().min(1),
}

const PostponementSchema = z.discriminatedUnion('kind', [
  /** At an instant: an hour after the tap. */
  z.object({ ...postponementBase, kind: z.literal('at'), dueAt: z.number().int() }),
  /** The morning after `fromDay`, the day the tap belongs to (`reminderDay`). No instant is kept, so a clock change cannot move it. */
  z.object({ ...postponementBase, kind: z.literal('morning'), fromDay: DaySchema }),
])
export type Postponement = z.infer<typeof PostponementSchema>

/** The key of the reminder of a day. The notification centre and the ledger take a key whole: nothing reads it back into its parts. */
export function reminderKey(userId: string, day: string, seq: number): string {
  return `rem:${userId}:${day}:${seq}`
}

/**
 * The key of a reminder sent again: the one of the tapped reminder with how many times it was postponed (`…:p1`,
 * `…:p2`). A reminder takes one "later", so no two taps make the same key, and the same tap always makes the same one.
 */
export function postponedKey(tappedKey: string): string {
  const [, root = tappedKey, times = '0'] = /^(.*):p(\d+)$/.exec(tappedKey) ?? []
  return `${root}:p${Number(times) + 1}`
}

/** The calendar day `days` after `day` (`YYYY-MM-DD`): days are counted on the calendar, never as 24 hours of a clock. */
function dayPlus(day: string, days: number): string {
  const [year = 1970, month = 1, date = 1] = day.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, date + days)).toISOString().slice(0, 10)
}
const dayAfter = (day: string): string => dayPlus(day, 1)
const dayBefore = (day: string): string => dayPlus(day, -1)

/** Whether a postponed reminder is to be sent now, in the learner's zone. One that is long past (a hub that was down) is due at once. */
export function postponementDue(postponement: Postponement, now: Date, zone: string): boolean {
  if (postponement.kind === 'at') return now.getTime() >= postponement.dueAt
  const local = localTime(now, zone)
  const morning = dayAfter(postponement.fromDay)
  return local.day > morning || (local.day === morning && local.minutes >= MORNING_MINUTES)
}

/** When a learner is reminded: what decides which day an instant belongs to. */
export type ReminderClock = Pick<Progress['reminder'], 'time' | 'timeZone'>

/**
 * The day an instant belongs to for the reminders: the night is still the day before, until 08:00, or until the
 * learner's reminder time when that is earlier.
 */
export function reminderDay(at: Date, { time, timeZone }: ReminderClock): string {
  const [hours = 0, minutes = 0] = time.split(':').map(Number)
  const nightEnds = Math.min(MORNING_MINUTES, hours * 60 + minutes)
  const local = localTime(at, timeZone)
  return local.minutes >= nightEnds ? local.day : dayBefore(local.day)
}

/** The day the tap belongs to (`reminderDay`). */
export function dayOfTap(postponement: Postponement, clock: ReminderClock): string {
  return postponement.kind === 'morning' ? postponement.fromDay : reminderDay(new Date(postponement.dueAt - HOUR_MS), clock)
}

/**
 * The day a postponed reminder is the reminder of, and so whose own reminder it replaces: the day of the tap for "in
 * 1 hour", the morning after it for "tomorrow morning". One sent on a later day than the one it was due on (a hub that
 * was down) is the reminder of the day it is sent.
 */
export function dayOfPostponed(postponement: Postponement, now: Date, clock: ReminderClock): string {
  const morning = postponement.kind === 'morning'
  const meant = morning ? dayAfter(postponement.fromDay) : dayOfTap(postponement, clock)
  const due = morning ? meant : reminderDay(new Date(postponement.dueAt), clock)
  const today = reminderDay(now, clock)
  return today > due ? today : meant
}

/** A JSON column comes back parsed from the engine and as text from a plainer store: both read the same. */
function structured(value: unknown): unknown {
  if (typeof value !== 'string') return value
  try {
    const parsed: unknown = JSON.parse(value)
    return parsed
  } catch {
    return null
  }
}

function raisedOf(row: Readonly<Record<string, unknown>>): RaisedRow | null {
  const read = RaisedRowSchema.safeParse({ ...row, steps: structured(row['steps']), postponed: structured(row['postponed'] ?? null) })
  return read.success ? read.data : null
}

/** The tapped key of a row stored before it was kept: the reminder of the day of the tap, under the count the row has. */
function tappedKeyOf(row: Readonly<Record<string, unknown>>): string {
  const { userId, fromDay, dueAt, seq } = row
  const day = typeof fromDay === 'string' ? fromDay : new Date(Number(dueAt) - HOUR_MS).toISOString().slice(0, 10)
  return reminderKey(String(userId), day, Number(seq))
}

function postponementOf(row: Readonly<Record<string, unknown>>): Postponement | null {
  const { scope: _scope, ...rest } = row
  const kept = Object.fromEntries(Object.entries(rest).filter(([, value]) => value !== null && value !== undefined))
  const read = PostponementSchema.safeParse('tappedKey' in kept ? kept : { ...kept, tappedKey: tappedKeyOf(kept) })
  return read.success ? read.data : null
}

export class ReminderLedger {
  constructor(private readonly door: StoreDoor) {}

  async declare(): Promise<void> {
    await this.door.declare({
      collection: RAISED_COLLECTION,
      columns: [
        { name: 'userId', type: 'TEXT', notNull: true },
        { name: 'occurrenceKey', type: 'TEXT', notNull: true },
        { name: 'pair', type: 'TEXT', notNull: true },
        { name: 'day', type: 'TEXT', notNull: true },
        { name: 'raisedAt', type: 'TEXT', notNull: true },
        { name: 'seq', type: 'INTEGER', notNull: true },
        { name: 'steps', type: 'JSON', notNull: true },
        { name: 'postponed', type: 'JSON' },
      ],
      primaryKey: ['userId', 'occurrenceKey'],
    })
    await this.door.declare({
      collection: POSTPONED_COLLECTION,
      columns: [
        { name: 'userId', type: 'TEXT', notNull: true },
        { name: 'scope', type: 'TEXT', notNull: true },
        { name: 'kind', type: 'TEXT', notNull: true },
        { name: 'dueAt', type: 'INTEGER' },
        { name: 'fromDay', type: 'TEXT' },
        { name: 'seq', type: 'INTEGER', notNull: true },
        { name: 'pair', type: 'TEXT', notNull: true },
        // Not in the rows of the first version of this collection.
        { name: 'tappedKey', type: 'TEXT' },
      ],
      primaryKey: ['userId', 'scope'],
    })
  }

  /** The reminder raised for this learner under this key, or null: the query names the user, so nobody else's row can come back. */
  async raised(userId: string, occurrenceKey: string): Promise<RaisedRow | null> {
    const [row] = await this.door.query(RAISED_COLLECTION, { userId, occurrenceKey })
    return row === undefined ? null : raisedOf(row)
  }

  async putRaised(row: RaisedRow): Promise<void> {
    await this.door.upsert(RAISED_COLLECTION, ['userId', 'occurrenceKey'], [{ ...row, steps: [...row.steps] }])
  }

  /** Removes the rows of reminders raised before `day` (UTC), whatever day they are the reminder of; returns how many. */
  async dropRaisedBefore(day: string): Promise<number> {
    const old = new Set<string>()
    for (let offset = 0; ; offset += PAGE) {
      const rows = await this.door.query(RAISED_COLLECTION, {}, { limit: PAGE, offset })
      for (const row of rows) {
        const at = row['raisedAt']
        if (typeof at === 'string' && at < day) old.add(at)
      }
      if (rows.length < PAGE) break
    }
    let removed = 0
    for (const at of old) removed += await this.door.deleteWhere(RAISED_COLLECTION, { raisedAt: at })
    return removed
  }

  async postponements(): Promise<readonly Postponement[]> {
    const out: Postponement[] = []
    for (let offset = 0; ; offset += PAGE) {
      const rows = await this.door.query(POSTPONED_COLLECTION, {}, { limit: PAGE, offset })
      for (const row of rows) {
        const read = postponementOf(row)
        if (read !== null) out.push(read)
      }
      if (rows.length < PAGE) break
    }
    return out
  }

  /** One per learner: a later one takes the place of the earlier, which is returned. Null when it replaces none. */
  async postpone(postponement: Postponement): Promise<Postponement | null> {
    const [held] = await this.door.query(POSTPONED_COLLECTION, { userId: postponement.userId, scope: POSTPONE_SCOPE })
    const before = held === undefined ? null : postponementOf(held)
    const row = postponement.kind === 'at' ? { ...postponement, fromDay: null } : { ...postponement, dueAt: null }
    await this.door.upsert(POSTPONED_COLLECTION, ['userId', 'scope'], [{ ...row, scope: POSTPONE_SCOPE }])
    return before === null || before.tappedKey === postponement.tappedKey ? null : before
  }

  /** Forgets this postponement, and not one stored after it was read. Called in the learner's queue, where taps are stored. */
  async clearPostponement({ userId, tappedKey }: Postponement): Promise<void> {
    const [row] = await this.door.query(POSTPONED_COLLECTION, { userId, scope: POSTPONE_SCOPE })
    if (row === undefined || postponementOf(row)?.tappedKey !== tappedKey) return
    await this.door.deleteWhere(POSTPONED_COLLECTION, { userId, scope: POSTPONE_SCOPE })
  }

  async deleteUser(userId: string): Promise<void> {
    await this.door.deleteWhere(RAISED_COLLECTION, { userId })
    await this.door.deleteWhere(POSTPONED_COLLECTION, { userId })
  }
}
