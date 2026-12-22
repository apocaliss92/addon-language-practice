/**
 * The phone's side of keeping its progress and the hub's the same, as pure logic over a small port so the
 * app and the specs run the same code. The phone is the first copy: a change is applied locally at once and
 * queued as operations (`outbox`, kept on the phone so it survives a restart and being offline). A sync
 * reads the hub's document, merges it in, replaces the queue with exactly what the hub still lacks (so a
 * retry whose answer was lost sends nothing twice, and a copy that was never uploaded catches up), and
 * sends the queue in bounded batches.
 */
import { emptyProgress, mergeProgress, type Progress } from './progress.js'
import { MAX_OPS_PER_BATCH, diffOps, type Ack, type ProgressOp } from './progress-ops.js'

export interface SyncState {
  readonly progress: Progress
  readonly outbox: readonly ProgressOp[]
}

export interface FetchedProgress {
  /** `null` when the hub has nothing for this pair. */
  readonly progress: Progress | null
  /** The hub's revision still equals the one asked about: nothing to merge. */
  readonly notModified: boolean
}

export interface SyncPort {
  fetch(pair: string, knownRev: number): Promise<FetchedProgress>
  send(pair: string, ops: readonly ProgressOp[]): Promise<Ack>
}

/** The hub refused a batch as malformed: it will never be accepted, so it is dropped, not retried. */
export class OpsRejected extends Error {}

/** The hub holds a newer document than this app understands: nothing is written, and the app must be updated. */
export class AppNeedsUpdate extends Error {}

/** A batch stays far below the route's body cap. */
export const MAX_BATCH_BYTES = 200 * 1024

export interface SyncResult {
  readonly state: SyncState
  /** What stopped the sync (offline, the hub down); the state is still the best known. */
  readonly error: unknown
}

export function hasPendingSettings(outbox: readonly ProgressOp[]): boolean {
  return outbox.some((op) => op.op === 'settings')
}

/** A change the learner made: applied to the local document, queued as operations. */
export function applyLocalChange(state: SyncState, next: Progress, newId: () => string): SyncState {
  return { progress: next, outbox: coalesceSettings([...state.outbox, ...diffOps(state.progress, next, newId)]) }
}

/**
 * Settings changes still waiting are one operation (the later fields win, the older base is kept): two
 * edits made offline on one revision must not look like a replay of each other to the hub.
 */
export function coalesceSettings(outbox: readonly ProgressOp[]): readonly ProgressOp[] {
  const settings = outbox.filter((op) => op.op === 'settings')
  if (settings.length < 2) return outbox
  const first = settings[0]
  const last = settings[settings.length - 1]
  if (first === undefined || last === undefined || first.op !== 'settings') return outbox
  const merged: ProgressOp = { ...first, ...Object.fromEntries(settings.flatMap((op) => (op.op === 'settings' ? Object.entries(op) : []))), id: last.id, basedOn: first.basedOn }
  return [...outbox.filter((op) => op.op !== 'settings'), merged]
}

function takeBatch(outbox: readonly ProgressOp[]): { readonly batch: readonly ProgressOp[]; readonly rest: readonly ProgressOp[] } {
  let bytes = 0
  let count = 0
  for (const op of outbox) {
    const size = JSON.stringify(op).length
    if (count > 0 && (count >= MAX_OPS_PER_BATCH || bytes + size > MAX_BATCH_BYTES)) break
    bytes += size
    count += 1
  }
  return { batch: outbox.slice(0, count), rest: outbox.slice(count) }
}

function withHubSettings(progress: Progress, hub: Pick<Progress, 'level' | 'reminder' | 'reviewMinutes' | 'activities' | 'settingsRev'>): Progress {
  return {
    ...progress,
    level: hub.level,
    reminder: hub.reminder,
    reviewMinutes: hub.reviewMinutes,
    activities: hub.activities,
    settingsRev: hub.settingsRev,
  }
}

/**
 * Merges the hub's document into the local one. Data is a union. The settings are the hub's unless a
 * settings change of this phone is still waiting to be sent: the hub counts those in arrival order, and a
 * phone clock is never consulted.
 */
export function adoptRemote(local: Progress, remote: Progress, outbox: readonly ProgressOp[]): Progress {
  const merged = mergeProgress(local, remote)
  if (!hasPendingSettings(outbox)) return withHubSettings(merged, remote)
  return { ...withHubSettings(merged, local), settingsRev: remote.settingsRev }
}

function adoptAck(progress: Progress, ack: Ack, outbox: readonly ProgressOp[]): Progress {
  const settled = hasPendingSettings(outbox) ? progress : withHubSettings(progress, ack.settings)
  // Our own batch moved the hub revision by one: when that is all that moved, nobody else wrote.
  const ours = ack.rev === progress.rev + (ack.applied > 0 ? 1 : 0)
  return ours ? { ...settled, rev: ack.rev } : settled
}

export async function runSync(state: SyncState, port: SyncPort, newId: () => string, now: Date): Promise<SyncResult> {
  let progress = state.progress
  let outbox = state.outbox
  const pair = progress.pair
  try {
    const fetched = await port.fetch(pair, progress.rev)
    if (!fetched.notModified) {
      const remote = fetched.progress ?? emptyProgress(pair, now)
      progress = fetched.progress === null ? progress : adoptRemote(progress, remote, outbox)
      outbox = diffOps(remote, progress, newId)
    }
    while (outbox.length > 0) {
      const { batch, rest } = takeBatch(outbox)
      try {
        const ack = await port.send(pair, batch)
        outbox = rest
        progress = adoptAck(progress, ack, outbox)
      } catch (error) {
        if (!(error instanceof OpsRejected)) throw error
        outbox = rest
      }
    }
    return { state: { progress, outbox }, error: null }
  } catch (error) {
    return { state: { progress, outbox }, error }
  }
}
