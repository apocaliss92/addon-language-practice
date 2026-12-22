/**
 * Per-user progress on the hub: one row per (user, language pair) in the addon's own collection
 * of the settings store. The row carries the whole progress as JSON (plus the ids of the operations
 * already applied, so a retry is applied once) and the two columns the reminder tick filters on, so
 * the tick never parses every learner's state. A row that no longer reads whole is salvaged part by
 * part and its raw copy is kept in `DAMAGED_COLLECTION` before the row is written again.
 */
import type { SettingsStoreClient } from '@dominevo/types'
import { emptyProgress, type Progress } from '../shared/progress.js'
import { applyOps, ackOf, type Ack, type ProgressOp } from '../shared/progress-ops.js'
import { fingerprint, readProgress } from '../shared/progress-read.js'

export const PROGRESS_COLLECTION = 'language-practice:progress'
/** One row per learner: the local day the last reminder was sent. Kept apart from the progress row so marking a day never rewrites progress a phone is saving at the same moment. */
export const REMINDED_COLLECTION = 'language-practice:reminded'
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

/** The narrow door the store keeps its rows behind; production adapts `ctx.api.settingsStore`, a spec is in memory. */
export interface StoreDoor {
  declare(declaration: StoreDeclaration): Promise<void>
  query(collection: string, where?: Readonly<Record<string, Scalar>>): Promise<readonly Record<string, unknown>[]>
  upsert(collection: string, conflict: readonly string[], rows: readonly Record<string, unknown>[]): Promise<void>
  deleteWhere(collection: string, where: Readonly<Record<string, Scalar>>): Promise<number>
}

export function settingsStoreDoor(client: SettingsStoreClient): StoreDoor {
  return {
    declare: async (declaration) => {
      await client.declareCollection.mutate({ ...declaration })
    },
    query: async (collection, where) =>
      (await client.query.query({ collection, ...(where ? { filter: { where } } : {}) })).map((record: { readonly data: Record<string, unknown> }) => ({ ...record.data })),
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

function isNewer(read: ReturnType<typeof readProgress>): boolean {
  return read !== null && read.dropped.some((d) => d.part === 'newer-version')
}

export class ProgressStore {
  /** One write at a time per (user, pair): the row is read, changed and written back. */
  private readonly queues = new Map<string, Promise<unknown>>()

  constructor(
    private readonly door: StoreDoor,
    private readonly now: () => Date = () => new Date(),
    private readonly onDamaged: (userId: string, pair: string, parts: string) => void = () => undefined,
  ) {}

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
      collection: REMINDED_COLLECTION,
      columns: [
        { name: 'userId', type: 'TEXT', notNull: true },
        { name: 'day', type: 'TEXT', notNull: true },
      ],
      primaryKey: ['userId'],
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
  }

  private async row(userId: string, pair: string): Promise<Record<string, unknown> | undefined> {
    const rows = await this.door.query(PROGRESS_COLLECTION, { userId, pair })
    return rows[0]
  }

  /** The progress of a learner, or null when there is none (or nothing in the row can be read). Never writes. */
  async get(userId: string, pair: string): Promise<Progress | null> {
    const row = await this.row(userId, pair)
    if (row === undefined) return null
    const read = readProgress(row['state'], pair, this.now())
    if (isNewer(read)) throw new NewerDocument()
    return read?.progress ?? null
  }

  private serial<T>(key: string, work: () => Promise<T>): Promise<T> {
    const run = (this.queues.get(key) ?? Promise.resolve()).then(work, work)
    this.queues.set(key, run.catch(() => undefined))
    return run
  }

  /**
   * Applies a batch of operations to the learner's document and answers the revisions and settings. An
   * operation seen before changes nothing. If the stored row was not whole, its raw copy is written to
   * the damaged collection first; when that write fails nothing is changed.
   */
  apply(userId: string, pair: string, ops: readonly ProgressOp[]): Promise<Ack> {
    return this.serial(`${userId}\u0000${pair}`, async () => {
      const row = await this.row(userId, pair)
      const read = row === undefined ? null : readProgress(row['state'], pair, this.now())
      if (isNewer(read)) throw new NewerDocument()
      // A v1 row is rewritten as v2 by this write: its raw copy is kept once, like any row the read had to repair.
      if (row !== undefined && (read === null || read.dropped.length > 0 || read.migratedFrom !== null)) {
        const raw = row['state']
        await this.door.upsert(DAMAGED_COLLECTION, ['userId', 'pair', 'fingerprint'], [
          { userId, pair, fingerprint: fingerprint(raw), raw, savedAt: this.now().toISOString() },
        ])
        this.onDamaged(userId, pair, read === null ? 'unreadable' : read.dropped.length === 0 ? `migrated from v${read.migratedFrom}` : read.dropped.map((d) => `${d.part} (${d.count})`).join(', '))
      }
      const base = read?.progress ?? emptyProgress(pair, this.now())
      const result = applyOps(base, ops, row === undefined ? [] : appliedIdsOf(row['state']), this.now())
      await this.door.upsert(PROGRESS_COLLECTION, ['userId', 'pair'], [
        {
          userId,
          pair,
          state: { ...result.progress, appliedIds: result.appliedIds },
          reminderEnabled: result.progress.reminder.enabled,
          updatedAt: result.progress.updatedAt,
        },
      ])
      return ackOf(result.progress, result.applied)
    })
  }

  async reminderCandidates(): Promise<readonly ReminderCandidate[]> {
    const rows = await this.door.query(PROGRESS_COLLECTION, { reminderEnabled: true })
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
      const read = readProgress(row['state'], pair, this.now())
      if (userId !== null && read !== null) {
        out.push({ userId, progress: read.progress, lastReminderDay: days.get(userId) ?? null })
      }
    }
    return out
  }

  /** Writes only the learner's last-reminded day; the progress rows are never touched. */
  async markReminded(userId: string, day: string): Promise<void> {
    await this.door.upsert(REMINDED_COLLECTION, ['userId'], [{ userId, day }])
  }

  /** Everything one user has here (the user is gone). Returns the number of progress rows removed. */
  async deleteUser(userId: string): Promise<number> {
    await this.door.deleteWhere(REMINDED_COLLECTION, { userId })
    await this.door.deleteWhere(DAMAGED_COLLECTION, { userId })
    return this.door.deleteWhere(PROGRESS_COLLECTION, { userId })
  }
}
