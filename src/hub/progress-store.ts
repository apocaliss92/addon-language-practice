/**
 * Per-user progress on the hub: one row per (user, language pair) in the addon's own collection
 * of the settings store. The row carries the whole progress as JSON plus the two columns the
 * reminder tick filters on, so the tick never parses every learner's state.
 */
import type { SettingsStoreClient } from '@dominevo/types'
import { ProgressSchema, mergeProgress, type Progress } from '../shared/progress.js'

export const PROGRESS_COLLECTION = 'language-practice:progress'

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

export class ProgressStore {
  constructor(private readonly door: StoreDoor) {}

  async init(): Promise<void> {
    await this.door.declare({
      collection: PROGRESS_COLLECTION,
      columns: [
        { name: 'userId', type: 'TEXT', notNull: true },
        { name: 'pair', type: 'TEXT', notNull: true },
        { name: 'state', type: 'JSON', notNull: true },
        { name: 'reminderEnabled', type: 'BOOLEAN', notNull: true },
        { name: 'lastReminderDay', type: 'TEXT' },
        { name: 'updatedAt', type: 'TEXT', notNull: true },
      ],
      primaryKey: ['userId', 'pair'],
    })
  }

  private async row(userId: string, pair: string): Promise<Record<string, unknown> | undefined> {
    const rows = await this.door.query(PROGRESS_COLLECTION, { userId, pair })
    return rows[0]
  }

  async get(userId: string, pair: string): Promise<Progress | null> {
    const row = await this.row(userId, pair)
    if (row === undefined) return null
    const parsed = ProgressSchema.safeParse(row['state'])
    return parsed.success ? parsed.data : null
  }

  /** Stores the merge of the incoming progress and the stored one, and returns it. */
  async save(userId: string, incoming: Progress): Promise<Progress> {
    const row = await this.row(userId, incoming.pair)
    const stored = row === undefined ? null : ProgressSchema.safeParse(row['state'])
    const merged = stored?.success ? mergeProgress(stored.data, incoming) : incoming
    await this.door.upsert(PROGRESS_COLLECTION, ['userId', 'pair'], [
      {
        userId,
        pair: merged.pair,
        state: merged,
        reminderEnabled: merged.reminder.enabled,
        lastReminderDay: row === undefined ? null : asString(row['lastReminderDay']),
        updatedAt: merged.updatedAt,
      },
    ])
    return merged
  }

  async reminderCandidates(): Promise<readonly ReminderCandidate[]> {
    const rows = await this.door.query(PROGRESS_COLLECTION, { reminderEnabled: true })
    const out: ReminderCandidate[] = []
    for (const row of rows) {
      const userId = asString(row['userId'])
      const parsed = ProgressSchema.safeParse(row['state'])
      if (userId !== null && parsed.success) {
        out.push({ userId, progress: parsed.data, lastReminderDay: asString(row['lastReminderDay']) })
      }
    }
    return out
  }

  async markReminded(userId: string, pair: string, day: string): Promise<void> {
    const row = await this.row(userId, pair)
    if (row === undefined) return
    await this.door.upsert(PROGRESS_COLLECTION, ['userId', 'pair'], [{ ...row, lastReminderDay: day }])
  }

  /** Everything one user has here (the user is gone). Returns the number of rows removed. */
  deleteUser(userId: string): Promise<number> {
    return this.door.deleteWhere(PROGRESS_COLLECTION, { userId })
  }
}
