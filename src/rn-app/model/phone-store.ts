/**
 * What the phone keeps for the ACTIVE language pair (and for one left, or reviewed from a reminder, until the
 * hub has all of it), in the device key-value store: a head (settings,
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
  /** The pair was read from a head that parsed: the earlier layout's keys, if any are left, are orphans. */
  readonly headValid: boolean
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
  const fromLegacy = async (): Promise<LoadedPair> => {
    const loaded = loadState(
      pair,
      { state: await store.getItem(`state:${pair}`), legacyProgress: await store.getItem(`progress:${pair}`), legacyOutbox: await store.getItem(`outbox:${pair}`) },
      now,
      zone,
      newId,
    )
    return { ...loaded, migrate: !loaded.fresh && !loaded.newerVersion, headValid: false }
  }
  if (head === null) return fromLegacy()
  const cards = await readAll(store, range.map(keys.cards))
  const lessons = await readAll(store, range.map(keys.lessons))
  const mistakesText = await store.getItem(keys.mistakes)
  const wordsText = await store.getItem(keys.words)
  const notesText = await store.getItem(keys.notes)
  const storiesText = await store.getItem(keys.stories)
  const outboxText = await store.getItem(keys.outbox)
  const dirty = (await store.getItem(keys.dirty)) !== null
  const read = assemble(pair, { head, cards: [...cards.values()], lessons: [...lessons.values()], mistakes: mistakesText, words: wordsText, notes: notesText, stories: storiesText }, now, zone)
  if (read === null) {
    // A head that cannot be read is not a commit marker: when the earlier layout's keys are still there they are the copy to move.
    const legacy = await fromLegacy()
    if (!legacy.fresh) return legacy
    return { state: { progress: { ...emptyProgress(pair, now), rev: 0 }, outbox: [], dirty: true }, keepRaw: head, newerVersion: false, fresh: false, migrate: false, headValid: false }
  }
  const queue = outboxText === null ? { ops: [], readable: true } : readOutbox(parseJson(outboxText))
  const newerVersion = read.dropped.some((d) => d.part === 'newer-version')
  const single: readonly (readonly [string, string | null])[] = [[keys.mistakes, mistakesText], [keys.words, wordsText], [keys.notes, notesText], [keys.stories, storiesText]]
  const keepRaw = read.dropped.length > 0 ? JSON.stringify(Object.fromEntries([[keys.head, head], ...single.filter(([, text]) => text !== null), ...cards, ...lessons])) : null
  const rev = queue.readable ? read.progress.rev : 0
  // A queue that cannot be read whole means the next sync compares the whole document with the hub's.
  const untrusted = dirty || !queue.readable
  return { state: { progress: { ...read.progress, rev }, outbox: queue.ops, ...(untrusted ? { dirty: true } : {}) }, keepRaw, newerVersion, fresh: false, migrate: false, headValid: true }
}

export interface Persisted {
  /** The keys that could not be written; empty means the phone holds what was asked. */
  readonly failed: readonly string[]
  /** The phone holds the "queue cannot be trusted" flag (also when only this save had to raise it). */
  readonly dirty: boolean
}

/**
 * Saves a change from `before` to `after` (everything when `before` is null), in this order: the queue,
 * then the shards, then the head. The head is the commit marker, so it is written only after every shard
 * landed: a failed shard stops the save before it. A queue that could not be written raises a small
 * `dirty` flag first (the next sync then compares the whole document with the hub's); when even that
 * cannot be written the save stops, and the caller still sends the change from memory.
 */
export async function persistPair(store: KeyValues, before: SyncState | null, after: SyncState): Promise<Persisted> {
  const keys = keysOf(after.progress.pair)
  const writes = valuesToWrite(before?.progress ?? null, after.progress)
  const head = writes.get(keys.head)
  writes.delete(keys.head)
  const failed: string[] = []
  let onDisk = before?.dirty === true
  const put = async (key: string, value: string | null): Promise<boolean> => {
    try {
      if (value === null) await store.removeItem(key)
      else await store.setItem(key, value)
      return true
    } catch {
      failed.push(key)
      return false
    }
  }
  let mustFlag = after.dirty === true
  if ((before === null || before.outbox !== after.outbox) && !(await put(keys.outbox, serialiseOutbox(after.outbox)))) mustFlag = true
  if (mustFlag && !onDisk) {
    if (!(await put(keys.dirty, '1'))) return { failed, dirty: false }
    onDisk = true
  }
  for (const [key, value] of writes) if (!(await put(key, value))) return { failed, dirty: onDisk }
  if (head !== undefined && !(await put(keys.head, head))) return { failed, dirty: onDisk }
  // A first save (nothing known about the phone) clears a flag left by an earlier one; a later one only when it set the flag.
  if (!mustFlag && (onDisk || before === null) && (await put(keys.dirty, null))) onDisk = false
  return { failed, dirty: onDisk }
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
  const { failed } = await persistPair(store, null, loaded.state)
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

/** How leaving a pair takes its turn among the other writes of the phone. */
export interface LeaveQueue {
  readonly run: <T>(task: () => Promise<T>) => Promise<T>
  /** False once somebody has taken the pair again. */
  readonly stillLeft: () => boolean
}
const AT_ONCE: LeaveQueue = { run: (task) => task(), stillLeft: () => true }

/**
 * The learner moved to another pair: the hub is the authority, so this pair leaves the phone only after the
 * hub has taken every change of it. Unsent changes, an unreachable hub or a failed save keep it. Resolves
 * true when the pair was removed. The hub is asked outside the queue of the writes: whoever needs the pair meanwhile
 * takes it without waiting for the hub, and then nothing is removed.
 */
export async function leavePair(store: KeyValues, pair: string, port: SyncPort, newId: () => string, now: Date, zone: string, queue: LeaveQueue = AT_ONCE): Promise<boolean> {
  const loaded = await queue.run(() => loadPair(store, pair, now, zone, newId))
  if (loaded.fresh || loaded.newerVersion || !queue.stillLeft()) return false
  const result = await runSync(loaded.state, port, newId, now)
  // A batch the hub refused is data the hub does not have: the pair stays, whatever the queue looks like now.
  if (result.error !== null || result.rejected > 0 || result.state.dirty === true || result.state.outbox.length > 0) return false
  return queue.run(async () => {
    if (!queue.stillLeft()) return false
    if (!loaded.migrate) {
      const saved = await persistPair(store, loaded.state, result.state)
      if (saved.failed.length > 0 || saved.dirty) return false
    }
    for (const key of [...keysOf(pair).all(), ...legacyKeysOf(pair)]) await store.removeItem(key)
    return true
  })
}

/**
 * Removes the earlier layout's keys of a pair whose new head is valid: a crash between writing the head
 * and removing them leaves them behind, and nothing reads them any more. Never runs without a valid head,
 * because then they are the only copy.
 */
export async function cleanOrphans(store: KeyValues, pair: string, loaded: LoadedPair): Promise<void> {
  if (!loaded.headValid) return
  for (const key of legacyKeysOf(pair)) {
    try {
      await store.removeItem(key)
    } catch {
      // kept for the next start
    }
  }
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
