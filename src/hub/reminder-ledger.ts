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
import { DaySchema } from '../shared/progress.js'
import { dayKey, localTime } from '../shared/time-zone.js'
import type { StoreDoor } from './progress-store.js'

export const RAISED_COLLECTION = 'language-practice:reminder-raised'
export const POSTPONED_COLLECTION = 'language-practice:reminder-postponed'
/** A collection keyed by one column gets an engine-assigned row id: the constant scope beside the user keeps the caller's key. */
const POSTPONE_SCOPE = 'postpone'
/** A reminder's row is kept this many local days: an answer to an older one is not expected. */
export const RAISED_KEPT_DAYS = 3
/** "Tomorrow morning" is not before this local time. */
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
  /** The learner's local day it was raised on. */
  day: DaySchema,
  raisedAt: z.string().min(1),
  /** 0 for the day's reminder, one more each time it is sent again. */
  seq: z.number().int().min(0),
  steps: z.array(RaisedStepSchema),
  postponed: PostponedSchema.nullable(),
})
export type RaisedRow = z.infer<typeof RaisedRowSchema>

const PostponementSchema = z.discriminatedUnion('kind', [
  /** At an instant: an hour after the tap. */
  z.object({ userId: z.string().min(1), kind: z.literal('at'), dueAt: z.number().int(), seq: z.number().int().min(0), pair: z.string().min(1) }),
  /** The morning after the local day of the tap. No instant is kept, so a clock change cannot move it. */
  z.object({ userId: z.string().min(1), kind: z.literal('morning'), fromDay: DaySchema, seq: z.number().int().min(0), pair: z.string().min(1) }),
])
export type Postponement = z.infer<typeof PostponementSchema>

/** The calendar day after `day` (`YYYY-MM-DD`): days are counted on the calendar, never as 24 hours of a clock. */
function dayAfter(day: string): string {
  const [year = 1970, month = 1, date = 1] = day.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, date + 1)).toISOString().slice(0, 10)
}

/** Whether a postponed reminder is to be sent now, in the learner's zone. One that is long past (a hub that was down) is due at once. */
export function postponementDue(postponement: Postponement, now: Date, zone: string): boolean {
  if (postponement.kind === 'at') return now.getTime() >= postponement.dueAt
  const local = localTime(now, zone)
  const morning = dayAfter(postponement.fromDay)
  return local.day > morning || (local.day === morning && local.minutes >= MORNING_MINUTES)
}

/**
 * Whether a postponed reminder takes the place of the regular one of `day`, so a learner gets one of the two:
 * the morning one does on the day it is sent. The one an hour later does on the day it was asked for; asked for late in
 * the evening it arrives after midnight and still belongs to that evening, so the next day keeps its own reminder.
 */
export function replacesReminderOf(postponement: Postponement, day: string, zone: string): boolean {
  if (postponement.kind === 'morning') return dayAfter(postponement.fromDay) <= day
  return dayKey(new Date(postponement.dueAt), zone) === day && dayKey(new Date(postponement.dueAt - HOUR_MS), zone) === day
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

function postponementOf(row: Readonly<Record<string, unknown>>): Postponement | null {
  const { scope: _scope, ...rest } = row
  const kept = Object.fromEntries(Object.entries(rest).filter(([, value]) => value !== null))
  const read = PostponementSchema.safeParse(kept)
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

  /** Removes the rows of reminders raised before `day`; returns how many. */
  async dropRaisedBefore(day: string): Promise<number> {
    const old = new Set<string>()
    for (let offset = 0; ; offset += PAGE) {
      const rows = await this.door.query(RAISED_COLLECTION, {}, { limit: PAGE, offset })
      for (const row of rows) {
        const at = row['day']
        if (typeof at === 'string' && at < day) old.add(at)
      }
      if (rows.length < PAGE) break
    }
    let removed = 0
    for (const at of old) removed += await this.door.deleteWhere(RAISED_COLLECTION, { day: at })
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

  /** One per learner: a later one takes the place of the earlier. */
  async postpone(postponement: Postponement): Promise<void> {
    const row = postponement.kind === 'at' ? { ...postponement, fromDay: null } : { ...postponement, dueAt: null }
    await this.door.upsert(POSTPONED_COLLECTION, ['userId', 'scope'], [{ ...row, scope: POSTPONE_SCOPE }])
  }

  async clearPostponement(userId: string): Promise<void> {
    await this.door.deleteWhere(POSTPONED_COLLECTION, { userId, scope: POSTPONE_SCOPE })
  }

  async deleteUser(userId: string): Promise<void> {
    await this.door.deleteWhere(RAISED_COLLECTION, { userId })
    await this.door.deleteWhere(POSTPONED_COLLECTION, { userId })
  }
}
