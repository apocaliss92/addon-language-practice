/**
 * What the phone keeps for the ACTIVE language pair, in the device key-value store: a head (settings,
 * streak, days), 32 card shards, 32 lesson shards and the queue of unsent operations, each its own value
 * (`src/shared/layout.ts`). One answer rewrites the queue, one shard and the head. Unit and idiom files are
 * never kept here.
 *
 * Order of a save: the queue, then the shards, then the head. A crash in between leaves a queue that holds
 * more than the shards do, which is harmless (operations are applied once, by id); the other order could
 * leave a change in the document that nothing would ever send. A write that fails is reported by key and
 * never thrown: the state in memory stays whole and the sync still sends it.
 */
import { assemble, keysOf, valuesToWrite } from '../../shared/layout.js'
import { emptyProgress } from '../../shared/progress.js'
import { fingerprint } from '../../shared/progress-read.js'
import { loadState, readOutbox, serialiseOutbox, type LoadedState } from '../../shared/local-state.js'
import { SHARD_COUNT } from '../../shared/shard.js'
import { runSync, type SyncPort, type SyncState } from '../../shared/sync.js'

/** The device key-value store, as far as the pair layout needs it. */
export interface KeyValues {
  readonly getItem: (key: string) => Promise<string | null>
  readonly setItem: (key: string, value: string) => Promise<void>
  readonly removeItem: (key: string) => Promise<void>
}

/** The keys of the previous layouts of one pair: the single `state` value, and the two before it. */
export const legacyKeysOf = (pair: string): readonly string[] => [`state:${pair}`, `progress:${pair}`, `outbox:${pair}`]

/** The raw copy of a stored progress that could not be read whole, kept before anything is written over it. */
export const rawKeyOf = (pair: string, raw: string): string => `progress-raw:${pair}:${fingerprint(raw)}`

export interface LoadedPair extends LoadedState {
  /** The pair was read from the previous layout: it has to be written in the new one (`migrateLegacy`). */
  readonly migrate: boolean
}

const range = Array.from({ length: SHARD_COUNT }, (_, i) => i)

async function readAll(store: KeyValues, keys: readonly string[]): Promise<Map<string, string>> {
  const found = new Map<string, string>()
  for (const key of keys) {
    const value = await store.getItem(key)
    if (value !== null) found.set(key, value)
  }
  return found
}

function parseJson(text: string | null): unknown {
  if (text === null) return null
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

export async function loadPair(store: KeyValues, pair: string, now: Date, zone: string, newId: () => string): Promise<LoadedPair> {
  const keys = keysOf(pair)
  const head = await store.getItem(keys.head)
  if (head === null) {
    const loaded = loadState(
      pair,
      { state: await store.getItem(`state:${pair}`), legacyProgress: await store.getItem(`progress:${pair}`), legacyOutbox: await store.getItem(`outbox:${pair}`) },
      now,
      zone,
      newId,
    )
    return { ...loaded, migrate: !loaded.fresh && !loaded.newerVersion }
  }
  const cards = await readAll(store, range.map(keys.cards))
  const lessons = await readAll(store, range.map(keys.lessons))
  const outboxText = await store.getItem(keys.outbox)
  const read = assemble(pair, head, [...cards.values()], [...lessons.values()], now, zone)
  const queue = outboxText === null ? { ops: [], readable: true } : readOutbox(parseJson(outboxText))
  if (read === null) {
    return { state: { progress: { ...emptyProgress(pair, now), rev: 0 }, outbox: queue.ops }, keepRaw: head, newerVersion: false, fresh: false, migrate: false }
  }
  const newerVersion = read.dropped.some((d) => d.part === 'newer-version')
  const keepRaw = read.dropped.length > 0 ? JSON.stringify(Object.fromEntries([[keys.head, head], ...cards, ...lessons])) : null
  const rev = queue.readable ? read.progress.rev : 0
  return { state: { progress: { ...read.progress, rev }, outbox: queue.ops }, keepRaw, newerVersion, fresh: false, migrate: false }
}

/**
 * Saves a change from `before` to `after` (everything when `before` is null). Returns the keys that could
 * not be written; an empty list means the phone holds `after`.
 */
export async function persistPair(store: KeyValues, before: SyncState | null, after: SyncState): Promise<readonly string[]> {
  const keys = keysOf(after.progress.pair)
  const writes = valuesToWrite(before?.progress ?? null, after.progress)
  const head = writes.get(keys.head)
  writes.delete(keys.head)
  const ordered: [string, string | null][] = []
  if (before === null || before.outbox !== after.outbox) ordered.push([keys.outbox, serialiseOutbox(after.outbox)])
  ordered.push(...writes)
  if (head !== undefined) ordered.push([keys.head, head])
  const failed: string[] = []
  for (const [key, value] of ordered) {
    try {
      if (value === null) await store.removeItem(key)
      else await store.setItem(key, value)
    } catch {
      failed.push(key)
    }
  }
  return failed
}

/**
 * Moves a pair read from the previous layout into the new one. Everything is written first, the raw copy of
 * a document that had to be repaired included; the old keys are removed only when every write succeeded,
 * and a failure keeps them (they are the only copy). Resolves true when the move is complete.
 */
export async function migrateLegacy(store: KeyValues, pair: string, loaded: LoadedPair, report: (message: string) => void): Promise<boolean> {
  if (loaded.keepRaw !== null) {
    try {
      await store.setItem(rawKeyOf(pair, loaded.keepRaw), loaded.keepRaw)
    } catch (error: unknown) {
      report(`could not keep the raw copy of ${pair}; the old keys stay: ${error instanceof Error ? error.message : String(error)}`)
      return false
    }
  }
  const failed = await persistPair(store, null, loaded.state)
  if (failed.length > 0) {
    report(`could not write ${failed.length} keys of ${pair}; the old keys stay`)
    return false
  }
  for (const key of legacyKeysOf(pair)) {
    try {
      await store.removeItem(key)
    } catch (error: unknown) {
      report(`could not remove ${key}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  return true
}

/**
 * The learner moved to another pair: the hub is the authority, so this pair leaves the phone only after the
 * hub has taken every change of it. Unsent changes, an unreachable hub or a failed save keep it. Resolves
 * true when the pair was removed.
 */
export async function leavePair(store: KeyValues, pair: string, port: SyncPort, newId: () => string, now: Date, zone: string): Promise<boolean> {
  const loaded = await loadPair(store, pair, now, zone, newId)
  if (loaded.fresh || loaded.newerVersion) return false
  const result = await runSync(loaded.state, port, newId, now)
  const failed = loaded.migrate ? [] : await persistPair(store, loaded.state, result.state)
  if (result.error !== null || result.state.outbox.length > 0 || failed.length > 0) return false
  for (const key of [...keysOf(pair).all(), ...legacyKeysOf(pair)]) await store.removeItem(key)
  return true
}

/**
 * What the earlier builds left in key-value storage and nothing reads any more: the downloaded level files
 * (`module:<id>`, listed by `ids`), the cached catalog, the placement tests and the Wi-Fi switch. Read
 * first, removed after; a key that cannot be removed is tried again next start.
 */
export async function cleanLeftovers(store: KeyValues): Promise<void> {
  const ids = stringList(parseJson(await store.getItem('ids')))
  const catalog = parseJson(await store.getItem('catalog'))
  const pairs = new Set<string>()
  if (typeof catalog === 'object' && catalog !== null && 'levels' in catalog && Array.isArray(catalog.levels)) {
    for (const level of catalog.levels) if (typeof level === 'object' && level !== null && 'pair' in level && typeof level.pair === 'string') pairs.add(level.pair)
  }
  const keys = [...ids.map((id) => `module:${id}`), ...[...pairs].map((pair) => `placement:${pair}`), 'ids', 'catalog', 'wifi-only']
  for (const key of keys) {
    try {
      await store.removeItem(key)
    } catch {
      // kept for the next start
    }
  }
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []
}
