/**
 * Per-user progress on the hub, one row per (user, language pair, shard) in the addon's own collection of
 * the settings store: a `head` (settings, days, review minutes), 32 card shards, 32 lesson shards (the
 * layout of `src/shared/layout.ts`, the same function as the phone's) and `applied`, the ids of the
 * operations already applied, so a retry is applied once. An answer rewrites the head and one shard. Every
 * query names the user, so a person can never read another person's shard. The head row carries the one
 * column the reminder tick filters on. A progress that no longer reads whole is salvaged part by part and
 * its raw copy is kept in `DAMAGED_COLLECTION` before anything is written again.
 *
 * The earlier one-row-per-pair collection (`PROGRESS_COLLECTION`) is moved once, at `init`, and its row is
 * removed only after the shards were written.
 */
import type { SettingsStoreClient } from '@dominevo/types'
import { assemble, valuesToWrite } from '../shared/layout.js'
import { emptyProgress, type Progress } from '../shared/progress.js'
import { reviewFromNotification, type NotificationReview } from '../shared/notification-review.js'
import { applyOps, ackOf, diffOps, type Ack, type ProgressOp } from '../shared/progress-ops.js'
import { fingerprint, readProgress, type ReadProgress } from '../shared/progress-read.js'
import { ReminderLedger } from './reminder-ledger.js'

/** The earlier layout: one row per (user, pair) holding the whole document. Read and moved, never written. */
export const PROGRESS_COLLECTION = 'language-practice:progress'
/** One row per (user, pair, shard): `head`, `c00`..`c31`, `l00`..`l31`, `applied`. */
export const SHARDS_COLLECTION = 'language-practice:progress-shards'
/** One row per learner: the local day the last reminder was sent. Kept apart from the progress row so marking a day never rewrites progress a phone is saving at the same moment. */
/** A collection whose key is one column makes that column the row id, which the engine assigns: every key here has the constant `scope` beside the user (a composite key keeps the caller's own values). */
export const REMINDED_COLLECTION = 'language-practice:reminder-days'
const REMINDER_SCOPE = 'reminder'
const CHOICE_SCOPE = 'pair'
/** One row per learner: the language pair they work on, so a new phone, a new browser or a cleared storage still opens on it. */
export const CHOICE_COLLECTION = 'language-practice:pair-choice'
/** The raw copy of a progress row that could not be read whole, kept before anything is written over it. */
export const DAMAGED_COLLECTION = 'language-practice:progress-damaged'

export interface StoreColumn {
  readonly name: string
  readonly type: 'TEXT' | 'INTEGER' | 'REAL' | 'JSON' | 'BOOLEAN'
  readonly notNull?: boolean
}

export interface StoreDeclaration {
  readonly collection: string
  readonly columns: readonly StoreColumn[]
  readonly primaryKey: readonly string[]
}

type Scalar = string | number | boolean | null

/** A window of a query: the settings store caps one answer, so a long collection is read in pages. */
export interface QueryPage {
  readonly limit: number
  readonly offset: number
}

/** Rows read per query while the earlier collection is moved. */
export const MOVE_PAGE = 500
/** Far above a full course (about 15,200 cards, 350 lessons): a document past this is refused with its reason, never half stored. */
export const MAX_CARDS = 60_000
export const MAX_LESSONS = 4_000

export interface IdLimits {
  readonly cards: number
  readonly lessons: number
}

/** The narrow door the store keeps its rows behind; production adapts `ctx.api.settingsStore`, a spec is in memory. */
export interface StoreDoor {
  declare(declaration: StoreDeclaration): Promise<void>
  query(collection: string, where?: Readonly<Record<string, Scalar>>, page?: QueryPage): Promise<readonly Record<string, unknown>[]>
  upsert(collection: string, conflict: readonly string[], rows: readonly Record<string, unknown>[]): Promise<void>
  deleteWhere(collection: string, where: Readonly<Record<string, Scalar>>): Promise<number>
}

export function settingsStoreDoor(client: SettingsStoreClient): StoreDoor {
  return {
    declare: async (declaration) => {
      await client.declareCollection.mutate({ ...declaration })
    },
    query: async (collection, where, page) =>
      (await client.query.query({ collection, ...(where || page ? { filter: { ...(where ? { where } : {}), ...(page ?? {}) } } : {}) })).map((record: { readonly data: Record<string, unknown> }) => ({ ...record.data })),
    upsert: async (collection, conflict, rows) => {
      await client.upsertMany.mutate({ collection, conflict: [...conflict], records: rows.map((data) => ({ data })) })
    },
    deleteWhere: async (collection, where) => (await client.deleteWhere.mutate({ collection, filter: { where } })).deleted,
  }
}

export interface ReminderCandidate {
  readonly userId: string
  readonly progress: Progress
  readonly lastReminderDay: string | null
}

function asString(value: unknown): string | null {
  return typeof value === 'string' ? value : null
}

/**
 * A TEXT column that holds JSON text comes back from the settings engine already parsed (an object or an array),
 * so a reader that insisted on a string saw no shard at all and every learner looked new. The shard readers
 * take the text back by serialising what came; the order of keys is the one stored.
 */
function textOf(value: unknown): string | null {
  if (typeof value === 'string') return value
  if (value === null || value === undefined) return null
  return typeof value === 'object' ? JSON.stringify(value) : null
}

function parseIds(text: string | undefined): readonly string[] {
  if (text === undefined) return []
  try {
    const ids: unknown = JSON.parse(text)
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

function appliedIdsOf(state: unknown): readonly string[] {
  if (typeof state !== 'object' || state === null || !('appliedIds' in state)) return []
  const ids = state.appliedIds
  return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : []
}

/** The stored document was written by a newer version of the app: nothing here may read it as ours, or write over it. */
export class NewerDocument extends Error {
  constructor() {
    super('newer-version')
  }
}

/** A batch would leave a learner with more cards or lessons than any course holds; the message names which. */
export class TooManyIds extends Error {}

function isNewer(read: ReturnType<typeof readProgress>): boolean {
  return read !== null && read.dropped.some((d) => d.part === 'newer-version')
}

/** The shard name of a stored key: `p3:<pair>:c07` is `c07`. */
function shardKeyOf(key: string): string {
  return key.slice(key.lastIndexOf(':') + 1)
}

const HEAD = 'head'
const APPLIED = 'applied'

interface Loaded {
  readonly read: ReadProgress | null
  /** The stored values of the learner, by shard name (`head`, `cNN`, `lNN`, `applied`). */
  readonly values: ReadonlyMap<string, string>
}

/** What became of an answer given inside a notification: applied, or why not (`reviewFromNotification` of the shared model). */
export type NotificationReviewOutcome = 'applied' | 'no-card' | 'reviewed-today'

/** An operation id may be 64 characters long, and an answer id is that long by itself: its head, then the place of the operation. */
const answerOpId = (answerId: string, place: number): string => `na:${answerId.slice(0, 56)}:${place}`

export class ProgressStore {
  /** One write at a time per (user, pair): the shards are read, changed and written back. */
  private readonly queues = new Map<string, Promise<unknown>>()
  /** The reminders raised and postponed: rows of this store, declared and removed with it. */
  readonly reminders: ReminderLedger

  constructor(
    private readonly door: StoreDoor,
    private readonly now: () => Date = () => new Date(),
    private readonly onDamaged: (userId: string, pair: string, parts: string) => void = () => undefined,
    private readonly limits: IdLimits = { cards: MAX_CARDS, lessons: MAX_LESSONS },
  ) {
    this.reminders = new ReminderLedger(door)
  }

  async init(): Promise<void> {
    await this.door.declare({
      collection: PROGRESS_COLLECTION,
      columns: [
        { name: 'userId', type: 'TEXT', notNull: true },
        { name: 'pair', type: 'TEXT', notNull: true },
        { name: 'state', type: 'JSON', notNull: true },
        { name: 'reminderEnabled', type: 'BOOLEAN', notNull: true },
        { name: 'updatedAt', type: 'TEXT', notNull: true },
      ],
      primaryKey: ['userId', 'pair'],
    })
    await this.door.declare({
      collection: SHARDS_COLLECTION,
      columns: [
        { name: 'userId', type: 'TEXT', notNull: true },
        { name: 'pair', type: 'TEXT', notNull: true },
        { name: 'shard', type: 'TEXT', notNull: true },
        { name: 'value', type: 'TEXT', notNull: true },
        { name: 'reminderEnabled', type: 'BOOLEAN', notNull: true },
      ],
      primaryKey: ['userId', 'pair', 'shard'],
    })
    await this.door.declare({
      collection: REMINDED_COLLECTION,
      columns: [
        { name: 'userId', type: 'TEXT', notNull: true },
        { name: 'scope', type: 'TEXT', notNull: true },
        { name: 'day', type: 'TEXT', notNull: true },
      ],
      primaryKey: ['userId', 'scope'],
    })
    await this.door.declare({
      collection: DAMAGED_COLLECTION,
      columns: [
        { name: 'userId', type: 'TEXT', notNull: true },
        { name: 'pair', type: 'TEXT', notNull: true },
        { name: 'fingerprint', type: 'TEXT', notNull: true },
        { name: 'raw', type: 'JSON', notNull: true },
        { name: 'savedAt', type: 'TEXT', notNull: true },
      ],
      primaryKey: ['userId', 'pair', 'fingerprint'],
    })
    await this.door.declare({
      collection: CHOICE_COLLECTION,
      columns: [
        { name: 'userId', type: 'TEXT', notNull: true },
        { name: 'scope', type: 'TEXT', notNull: true },
        { name: 'pair', type: 'TEXT', notNull: true },
      ],
      primaryKey: ['userId', 'scope'],
    })
    await this.reminders.declare()
    await this.moveOldRows()
  }

  /** The pair the learner last chose, or null when none was ever kept here. */
  async getChoice(userId: string): Promise<string | null> {
    const [row] = await this.door.query(CHOICE_COLLECTION, { userId, scope: CHOICE_SCOPE })
    return asString(row?.['pair'])
  }

  /** Keeps the learner's choice of pair; the progress rows are never touched. */
  async setChoice(userId: string, pair: string): Promise<void> {
    await this.door.upsert(CHOICE_COLLECTION, ['userId', 'scope'], [{ userId, scope: CHOICE_SCOPE, pair }])
  }

  /**
   * The one-time move: every row of the earlier one-row-per-pair collection becomes shard rows, and the old
   * row is removed only after those writes succeeded (a failure leaves it for the next start). A row a newer
   * app wrote is left untouched.
   */
  private async moveOldRows(): Promise<void> {
    // The store caps one answer, so the old collection is read in pages. A moved row is gone from it; a row
    // left behind (a newer app's, or one that failed) stays at the front, so the next page skips that many.
    let stuck = 0
    for (;;) {
      const rows = await this.door.query(PROGRESS_COLLECTION, undefined, { limit: MOVE_PAGE, offset: stuck })
      if (rows.length === 0) return
      for (const row of rows) if (!(await this.moveOne(row))) stuck += 1
    }
  }

  /** Moves one old row; false when it stays where it is. */
  private async moveOne(row: Record<string, unknown>): Promise<boolean> {
    const userId = asString(row['userId'])
    const pair = asString(row['pair'])
    if (userId === null || pair === null) return false
    return this.serial(`${userId}\u0000${pair}`, async () => {
      const read = readProgress(row['state'], pair, this.now())
      if (isNewer(read)) return false
      await this.keepRawIfRepaired(userId, pair, row['state'], read)
      if (read !== null) {
        const applied = appliedIdsOf(row['state'])
        await this.write(userId, pair, valuesToWrite(null, read.progress), read.progress, applied)
      }
      await this.door.deleteWhere(PROGRESS_COLLECTION, { userId, pair })
      return true
    })
  }

  /** A progress the read had to repair, migrate or give up on keeps one raw copy before anything is written over it. */
  private async keepRawIfRepaired(userId: string, pair: string, raw: unknown, read: ReadProgress | null): Promise<void> {
    if (read !== null && read.dropped.length === 0 && read.migratedFrom === null) return
    await this.door.upsert(DAMAGED_COLLECTION, ['userId', 'pair', 'fingerprint'], [
      { userId, pair, fingerprint: fingerprint(raw), raw, savedAt: this.now().toISOString() },
    ])
    this.onDamaged(userId, pair, read === null ? 'unreadable' : read.dropped.length === 0 ? `migrated from v${read.migratedFrom}` : read.dropped.map((d) => `${d.part} (${d.count})`).join(', '))
  }

  /** Every stored value of one learner and pair; the query names the user, so no other person's shard can come back. */
  private async load(userId: string, pair: string): Promise<Loaded> {
    const rows = await this.door.query(SHARDS_COLLECTION, { userId, pair })
    const values = new Map<string, string>()
    for (const row of rows) {
      const shard = asString(row['shard'])
      const value = textOf(row['value'])
      if (shard !== null && value !== null) values.set(shard, value)
    }
    const head = values.get(HEAD)
    if (head === undefined) {
      // An old row a newer app wrote stays where it is (the move skipped it) and still refuses this learner's writes.
      const [old] = await this.door.query(PROGRESS_COLLECTION, { userId, pair })
      const oldRead = old === undefined ? null : readProgress(old['state'], pair, this.now())
      return { read: isNewer(oldRead) ? oldRead : null, values }
    }
    const pick = (letter: string): string[] => [...values].filter(([name]) => name.startsWith(letter)).map(([, value]) => value)
    return { read: assemble(pair, { head, cards: pick('c'), lessons: pick('l'), mistakes: pick('m')[0] ?? null, words: pick('w')[0] ?? null, notes: pick('n')[0] ?? null, stories: pick('s')[0] ?? null }, this.now()), values }
  }

  /** Writes the given stored values (a null removes the shard) and the applied ids; the head row carries the reminder column. */
  private async write(userId: string, pair: string, writes: ReadonlyMap<string, string | null>, after: Progress, appliedIds: readonly string[]): Promise<void> {
    const shards: Record<string, unknown>[] = []
    const removed: string[] = []
    let head: Record<string, unknown> | null = null
    for (const [key, value] of writes) {
      const shard = shardKeyOf(key)
      if (value === null) removed.push(shard)
      else if (shard === HEAD) head = { userId, pair, shard, value, reminderEnabled: after.reminder.enabled }
      else shards.push({ userId, pair, shard, value, reminderEnabled: false })
    }
    // The head is the commit marker: it lands only after every shard did, so a failure part way leaves the
    // earlier head over earlier shards. The applied ids come last, so a batch whose head did not land is applied again.
    if (shards.length > 0) await this.door.upsert(SHARDS_COLLECTION, ['userId', 'pair', 'shard'], shards)
    if (head !== null) await this.door.upsert(SHARDS_COLLECTION, ['userId', 'pair', 'shard'], [head])
    await this.door.upsert(SHARDS_COLLECTION, ['userId', 'pair', 'shard'], [{ userId, pair, shard: APPLIED, value: JSON.stringify(appliedIds), reminderEnabled: false }])
    for (const shard of removed) await this.door.deleteWhere(SHARDS_COLLECTION, { userId, pair, shard })
  }

  /** The progress of a learner, or null when there is none (or nothing in the row can be read). Never writes. */
  async get(userId: string, pair: string): Promise<Progress | null> {
    const { read } = await this.load(userId, pair)
    if (isNewer(read)) throw new NewerDocument()
    return read?.progress ?? null
  }

  private serial<T>(key: string, work: () => Promise<T>): Promise<T> {
    const run = (this.queues.get(key) ?? Promise.resolve()).then(work, work)
    this.queues.set(key, run.catch(() => undefined))
    return run
  }

  /**
   * Runs work that reads and writes back the learner's reminder rows, one at a time per learner. Its key is not one
   * of a language pair's, so the work may review a card, which waits in the queue of the pair.
   */
  inReminderQueue<T>(userId: string, work: () => Promise<T>): Promise<T> {
    return this.serial(`${userId}\u0000`, work)
  }

  /**
   * Applies a batch of operations to the learner's document and answers the revisions and settings. An
   * operation seen before changes nothing. Only the head and the shards the batch touched are written. If
   * the stored shards were not whole, their raw copy goes to the damaged collection first; when that write
   * fails nothing is changed.
   */
  apply(userId: string, pair: string, ops: readonly ProgressOp[]): Promise<Ack> {
    return this.serial(`${userId}\u0000${pair}`, async () => this.commit(userId, pair, await this.load(userId, pair), ops))
  }

  /**
   * An answer given inside a study reminder, applied once. It runs in the same queue as a phone's batch, so the
   * check "was this reviewed today?" and the write are one step. The changes go in as operations named after the
   * answer: the same answer handed over twice finds them applied, and once those ids have rolled out of the
   * remembered window the review of that day itself says so.
   */
  reviewFromNotification(userId: string, pair: string, answerId: string, review: NotificationReview): Promise<NotificationReviewOutcome> {
    return this.serial(`${userId}\u0000${pair}`, async () => {
      const loaded = await this.load(userId, pair)
      if (isNewer(loaded.read)) throw new NewerDocument()
      if (parseIds(loaded.values.get(APPLIED)).includes(answerOpId(answerId, 0))) return 'applied'
      const base = loaded.read?.progress
      if (base === undefined) return 'no-card'
      const result = reviewFromNotification(base, review)
      if (result.status !== 'apply') return result.status
      let place = 0
      const ops = diffOps(base, result.progress, () => answerOpId(answerId, place++))
      if (ops.length === 0) return 'reviewed-today'
      await this.commit(userId, pair, loaded, ops)
      return 'applied'
    })
  }

  /** The body of a write, inside the learner's queue: applies the operations to what was loaded and stores what changed. */
  private async commit(userId: string, pair: string, { read, values }: Loaded, ops: readonly ProgressOp[]): Promise<Ack> {
    if (isNewer(read)) throw new NewerDocument()
    if (values.has(HEAD) && (read === null || read.dropped.length > 0)) {
      await this.keepRawIfRepaired(userId, pair, Object.fromEntries(values), read)
    }
    const base = read?.progress ?? emptyProgress(pair, this.now())
    const known = parseIds(values.get(APPLIED))
    const result = applyOps(base, ops, known, this.now())
    const cards = Object.keys(result.progress.cards).length
    const lessons = Object.keys(result.progress.completed).length
    if (cards > this.limits.cards) throw new TooManyIds(`too many cards: ${cards} is past ${this.limits.cards}`)
    if (lessons > this.limits.lessons) throw new TooManyIds(`too many lessons: ${lessons} is past ${this.limits.lessons}`)
    // Shards that were not whole are written again from what could be read, so the raw copy is kept once and the next batch finds a working shard.
    const repair = values.has(HEAD) && read !== null && read.dropped.length > 0
    const writes = new Map(valuesToWrite(repair ? null : (read?.progress ?? null), result.progress))
    if (repair) {
      // A stored shard nothing could be read from is removed (its raw copy is kept), not left to be copied again.
      const rewritten = new Set([...writes.keys()].map(shardKeyOf))
      for (const name of values.keys()) if (name !== HEAD && name !== APPLIED && !rewritten.has(name)) writes.set(`${pair}:${name}`, null)
    }
    await this.write(userId, pair, writes, result.progress, result.appliedIds)
    return ackOf(result.progress, result.applied, ops)
  }

  async reminderCandidates(): Promise<readonly ReminderCandidate[]> {
    const rows = await this.door.query(SHARDS_COLLECTION, { shard: HEAD, reminderEnabled: true })
    const days = new Map<string, string>()
    for (const r of await this.door.query(REMINDED_COLLECTION, {})) {
      const u = asString(r['userId'])
      const d = asString(r['day'])
      if (u !== null && d !== null) days.set(u, d)
    }
    const out: ReminderCandidate[] = []
    for (const row of rows) {
      const userId = asString(row['userId'])
      const pair = asString(row['pair'])
      if (userId === null || pair === null) continue
      const { read } = await this.load(userId, pair)
      if (read !== null && !isNewer(read)) out.push({ userId, progress: read.progress, lastReminderDay: days.get(userId) ?? null })
    }
    return out
  }

  /** Writes only the learner's last-reminded day; the progress rows are never touched. */
  async markReminded(userId: string, day: string): Promise<void> {
    await this.door.upsert(REMINDED_COLLECTION, ['userId', 'scope'], [{ userId, scope: REMINDER_SCOPE, day }])
  }

  /** Everything one user has here (the user is gone). Returns the number of stored shard rows removed. */
  async deleteUser(userId: string): Promise<number> {
    await this.door.deleteWhere(REMINDED_COLLECTION, { userId })
    await this.reminders.deleteUser(userId)
    await this.door.deleteWhere(CHOICE_COLLECTION, { userId })
    await this.door.deleteWhere(DAMAGED_COLLECTION, { userId })
    await this.door.deleteWhere(PROGRESS_COLLECTION, { userId })
    return this.door.deleteWhere(SHARDS_COLLECTION, { userId })
  }
}
