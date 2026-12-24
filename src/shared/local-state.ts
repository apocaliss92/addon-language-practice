/**
 * What the phone keeps for one language pair: the progress and the queue of operations the hub has not
 * confirmed, as ONE stored value. They used to be two keys written one after the other, so a crash between
 * the two could leave a progress that moved on with a queue that did not (the hub would then never be
 * told). One value is one write: it is whole or it is the previous one.
 *
 * Reading it never loses a learner's work silently: a value this build cannot read is handed back raw to be
 * kept, a value written by a newer app is left exactly as it is, and a queue that cannot be read makes the
 * next sync compare the whole document with the hub's (revision 0), which rebuilds it.
 */
import { z } from 'zod'
import { emptyProgress, type Progress } from './progress.js'
import { ProgressOpSchema, diffOps, type ProgressOp } from './progress-ops.js'
import { readProgress } from './progress-read.js'
import type { SyncState } from './sync.js'

export const StoredStateSchema = z.object({ progress: z.unknown(), outbox: z.unknown() })

export function serialiseState(state: SyncState): string {
  return JSON.stringify({ progress: state.progress, outbox: state.outbox })
}

/** The values found on the device for one pair, as stored text (`null` = the key is absent). */
export interface StoredForPair {
  /** The single value written by this version. */
  readonly state: string | null
  /** The two keys of the previous version, read only while `state` is absent. */
  readonly legacyProgress: string | null
  readonly legacyOutbox: string | null
}

export interface LoadedState {
  readonly state: SyncState
  /** The raw text to keep before anything is written over it (unreadable parts, or a v1 document about to be rewritten). */
  readonly keepRaw: string | null
  /** The document was written by a newer app: it is not ours to rewrite, on the phone or on the hub. */
  readonly newerVersion: boolean
  /** Nothing was stored for this pair. */
  readonly fresh: boolean
}

function parseJson(text: string | null): unknown {
  if (text === null) return null
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

export function readOutbox(value: unknown): { readonly ops: readonly ProgressOp[]; readonly readable: boolean } {
  if (!Array.isArray(value)) return { ops: [], readable: false }
  const ops: ProgressOp[] = []
  let readable = true
  for (const entry of value) {
    const op = ProgressOpSchema.safeParse(entry)
    if (op.success) ops.push(op.data)
    else readable = false
  }
  return { ops, readable }
}

/** The settings a v1 phone holds that differ from a fresh document's: they were never sent, so they are queued as one settings operation. */
function migratedSettingsOps(pair: string, progress: Progress, now: Date, newId: () => string): readonly ProgressOp[] {
  const defaults = emptyProgress(pair, now)
  const settingsOnly: Progress = {
    ...defaults,
    level: progress.level,
    reminder: progress.reminder,
    ...(progress.guessWords === undefined ? {} : { guessWords: progress.guessWords }),
    reviewMinutes: progress.reviewMinutes,
    activities: progress.activities,
    settingsRev: progress.settingsRev,
  }
  return diffOps(defaults, settingsOnly, newId)
}

export function loadState(pair: string, stored: StoredForPair, now: Date, deviceZone: string, newId: () => string): LoadedState {
  const fresh = stored.state === null && stored.legacyProgress === null && stored.legacyOutbox === null
  const rawProgress = stored.state === null ? stored.legacyProgress : stored.state
  if (fresh || rawProgress === null) return { state: { progress: emptyProgress(pair, now), outbox: [] }, keepRaw: null, newerVersion: false, fresh: true }

  const parsed = parseJson(rawProgress)
  let documentValue: unknown = parsed
  let outboxValue: unknown = parseJson(stored.legacyOutbox)
  if (stored.state !== null) {
    const shape = StoredStateSchema.safeParse(parsed)
    documentValue = shape.success ? shape.data.progress : null
    outboxValue = shape.success ? shape.data.outbox : null
  }
  const read = readProgress(documentValue, pair, now, deviceZone)
  const newerVersion = read !== null && read.dropped.some((d) => d.part === 'newer-version')
  const progress = read === null ? emptyProgress(pair, now) : read.progress
  const queue = readOutbox(outboxValue)
  const damaged = read === null || read.dropped.length > 0
  const keepRaw = damaged || (read !== null && read.migratedFrom !== null) ? rawProgress : null

  if (read !== null && read.migratedFrom !== null) {
    return { state: { progress, outbox: [...migratedSettingsOps(pair, progress, now, newId), ...queue.ops] }, keepRaw, newerVersion, fresh: false }
  }
  // A queue that cannot be read whole: the next sync compares the whole document with the hub's.
  const rev = queue.readable ? progress.rev : 0
  return { state: { progress: { ...progress, rev }, outbox: queue.ops }, keepRaw, newerVersion, fresh: false }
}

/** The queue of unsent operations, as its own stored value. */
export function serialiseOutbox(outbox: readonly ProgressOp[]): string {
  return JSON.stringify(outbox)
}
