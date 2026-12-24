/**
 * The phone's side of keeping its progress and the hub's the same, as pure logic over a small port so the
 * app and the specs run the same code. The phone is the first copy: a change is applied locally at once and
 * queued as operations (`outbox`, kept on the phone so it survives a restart and being offline). A sync
 * reads the hub's document, merges it in, replaces the queue with exactly what the hub still lacks (so a
 * retry whose answer was lost sends nothing twice, and a copy that was never uploaded catches up), and
 * sends the queue in bounded batches.
 */
import { applyIdMap, applyIdMapToOps, idMapOf } from './id-maps.js'
import { ACTIVITIES, activitiesFrom, emptyProgress, mergeLessonRecords, mergeProgress, type LessonRecord, type Progress, type StoredCard } from './progress.js'
import { mergeMistake, type Mistake } from './mistakes.js'
import { mergeStories, type StoryRecords } from './story-progress.js'
import { squeezedDatedOps, withHubDates, withKeptDatedOps } from './dated-ops.js'
import { FIRST_OP_KINDS, MAX_CARDS_PER_OP, MAX_DAYS_PER_OP, MAX_MISTAKES_PER_OP, MAX_OPS_PER_BATCH, MAX_STORIES_PER_OP, diffOps, type Ack, type ProgressOp } from './progress-ops.js'

export interface SyncState {
  readonly progress: Progress
  readonly outbox: readonly ProgressOp[]
  /**
   * The queue cannot be trusted to hold everything the hub lacks (it was dropped for its size, could not be
   * saved, or a batch was refused): the next sync reads the hub's whole document and sends the difference,
   * and the flag is cleared only after the hub took all of it.
   */
  readonly dirty?: boolean
}

/** The queue never grows past this: beyond it the queue is dropped and the next sync sends the difference instead. */
export const MAX_OUTBOX_BYTES = 128 * 1024

export interface FetchedProgress {
  /** `null` when the hub has nothing for this pair. */
  readonly progress: Progress | null
  /** The hub's revision still equals the one asked about: nothing to merge. */
  readonly notModified: boolean
  /**
   * The kinds of operation the hub said it takes. Absent from a hub that does not say: it is then sent only
   * the kinds every hub has taken (`FIRST_OP_KINDS`).
   */
  readonly takes?: readonly string[]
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
  /** Operations the hub refused for good, each on its own, in this sync: dropped from the queue (the rest of their batch landed). */
  readonly rejected: number
  /** The refused operations and the hub's reason, for the log. */
  readonly refused: readonly RefusedOp[]
  /**
   * Operations of a kind this hub does not take yet, left in the queue unsent: they go the first time the hub
   * says it takes them. Zero when the hub could not be asked.
   */
  readonly waiting: number
}

export interface RefusedOp {
  readonly op: ProgressOp
  readonly reason: string
}

export function hasPendingSettings(outbox: readonly ProgressOp[]): boolean {
  return outbox.some((op) => op.op === 'settings')
}

/** A change the learner made: applied to the local document, queued as operations, and the queue kept small. */
export function applyLocalChange(state: SyncState, next: Progress, newId: () => string): SyncState {
  const queued = coalesceOutbox([...state.outbox, ...diffOps(state.progress, next, newId)], newId)
  if (JSON.stringify(queued).length > MAX_OUTBOX_BYTES) return { progress: next, outbox: [], dirty: true }
  return { progress: next, outbox: queued, ...(state.dirty === true ? { dirty: true } : {}) }
}

/**
 * The queue holds the LAST state of what changed, not every step: one entry per card (the latest card), per
 * lesson (the records merged), the days and the daily blocks as one set, and one settings change. A year
 * offline is then as long as the number of things touched, not of answers given.
 */
export function coalesceOutbox(outbox: readonly ProgressOp[], newId: () => string): readonly ProgressOp[] {
  const cards = new Map<string, StoredCard>()
  const lessons = new Map<string, { id: string; record: LessonRecord }>()
  const days = new Set<string>()
  const daily = new Map<string, Set<string>>()
  const mistakes = new Map<string, Mistake>()
  let stories: StoryRecords = {}
  for (const op of outbox) {
    if (op.op === 'cards') for (const [id, card] of Object.entries(op.cards)) cards.set(id, card)
    else if (op.op === 'lesson') {
      const have = lessons.get(op.lessonId)
      lessons.set(op.lessonId, { id: op.id, record: have === undefined ? op.record : mergeLessonRecords(have.record, op.record) })
    } else if (op.op === 'days') for (const day of op.days) days.add(day)
    else if (op.op === 'mistakes') {
      for (const [id, entry] of Object.entries(op.entries)) {
        const have = mistakes.get(id)
        mistakes.set(id, have === undefined ? entry : mergeMistake(have, entry))
      }
    } else if (op.op === 'stories') stories = mergeStories(stories, op.stories)
    else if (op.op === 'daily') daily.set(op.day, new Set([...(daily.get(op.day) ?? []), ...op.blocks]))
  }
  const out: ProgressOp[] = []
  for (const [lessonId, { id, record }] of lessons) out.push({ op: 'lesson', id, lessonId, record })
  const cardEntries = [...cards]
  for (let i = 0; i < cardEntries.length; i += MAX_CARDS_PER_OP) out.push({ op: 'cards', id: newId(), cards: Object.fromEntries(cardEntries.slice(i, i + MAX_CARDS_PER_OP)) })
  const dayList = [...days].toSorted()
  for (let i = 0; i < dayList.length; i += MAX_DAYS_PER_OP) out.push({ op: 'days', id: newId(), days: dayList.slice(i, i + MAX_DAYS_PER_OP) })
  for (const [day, blocks] of daily) out.push({ op: 'daily', id: newId(), day, blocks: [...blocks].slice(0, 50) })
  const storyEntries = Object.entries(stories)
  for (let i = 0; i < storyEntries.length; i += MAX_STORIES_PER_OP) out.push({ op: 'stories', id: newId(), stories: Object.fromEntries(storyEntries.slice(i, i + MAX_STORIES_PER_OP)) })
  const mistakeEntries = [...mistakes]
  for (let i = 0; i < mistakeEntries.length; i += MAX_MISTAKES_PER_OP) out.push({ op: 'mistakes', id: newId(), entries: Object.fromEntries(mistakeEntries.slice(i, i + MAX_MISTAKES_PER_OP)) })
  out.push(...squeezedDatedOps(outbox, newId))
  return coalesceSettings([...out, ...outbox.filter((op) => op.op === 'settings')])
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

function withHubSettings(progress: Progress, hub: Pick<Progress, 'level' | 'reminder' | 'guessWords' | 'reviewMinutes' | 'activities' | 'activitiesKnown' | 'settingsRev'>): Progress {
  // A hub from before the words to guess does not say them: the phone's own value stands.
  const guessWords = hub.guessWords ?? progress.guessWords
  return {
    ...progress,
    level: hub.level,
    reminder: hub.reminder,
    ...(guessWords === undefined ? {} : { guessWords }),
    reviewMinutes: hub.reviewMinutes,
    activities: activitiesFrom(hub.activities, hub.activitiesKnown, progress.activities),
    settingsRev: hub.settingsRev,
  }
}

/**
 * The hub's document as this phone sees it. A document that does not say how many review activities it knew
 * says nothing about the ones added since: for those the phone's own choice stands, so an answer that does
 * not know a setting neither changes it nor looks like a difference to send back. The same holds for the
 * words a reminder asks (`guessWords`), which a hub from before them leaves out.
 */
function asSeenFrom(remote: Progress, local: Progress): Progress {
  const guessed = remote.guessWords !== undefined || local.guessWords === undefined ? remote : { ...remote, guessWords: local.guessWords }
  if (guessed.activitiesKnown !== undefined) return guessed
  return { ...guessed, activities: activitiesFrom(guessed.activities, undefined, local.activities), activitiesKnown: ACTIVITIES.length }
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
  const dated = withHubDates(settled, ack, outbox)
  return ours ? { ...dated, rev: ack.rev } : dated
}

/**
 * A state written against the ids of an older content version, under the new ones: the document and the queue
 * both. Applying it twice changes nothing (the same state comes back), so a phone may do it at every start and at every sync.
 */
export function withCurrentIds(state: SyncState, newId: () => string): SyncState {
  const map = idMapOf(state.progress.pair)
  if (map === null) return state
  const moved = applyIdMapToOps(state.outbox, map)
  const outbox = JSON.stringify(moved) === JSON.stringify(state.outbox) ? state.outbox : coalesceOutbox(moved, newId)
  const applied = applyIdMap(state.progress, map)
  const progress = JSON.stringify(applied) === JSON.stringify(state.progress) ? state.progress : applied
  return progress === state.progress && outbox === state.outbox ? state : { ...state, progress, outbox }
}

export async function runSync(initial: SyncState, port: SyncPort, newId: () => string, now: Date): Promise<SyncResult> {
  const state = withCurrentIds(initial, newId)
  let progress = state.progress
  let outbox = state.outbox
  const refused: RefusedOp[] = []
  const pair = progress.pair
  const wasDirty = state.dirty === true
  /** Null until the hub answered: nothing is sent before. */
  let takes: readonly string[] | null = null
  const sendable = (): readonly ProgressOp[] => outbox.filter((op) => takes !== null && takes.includes(op.op))
  const result = (error: unknown): SyncResult => {
    // Only a clean, whole pass clears the flag. A refused operation is dropped for good, so after a clean pass nothing is left to retry.
    const dirty = error !== null && (wasDirty || refused.length > 0)
    const waiting = takes === null ? 0 : outbox.length - sendable().length
    return { state: { progress, outbox, ...(dirty ? { dirty: true } : {}) }, error, rejected: refused.length, refused, waiting }
  }
  const leave = (ops: readonly ProgressOp[]): void => {
    outbox = outbox.filter((op) => !ops.includes(op))
  }
  /** Sends a batch; a batch refused for good is halved until the operation refused alone is found and dropped. Anything else (offline, a 5xx) throws and leaves the queue as it is. */
  const sendBatch = async (batch: readonly ProgressOp[]): Promise<void> => {
    try {
      const ack = await port.send(pair, batch)
      leave(batch)
      progress = adoptAck(progress, ack, outbox)
    } catch (error) {
      if (!(error instanceof OpsRejected)) throw error
      const [only] = batch
      if (only !== undefined && batch.length === 1) {
        refused.push({ op: only, reason: error.message })
        leave(batch)
        return
      }
      const middle = Math.ceil(batch.length / 2)
      await sendBatch(batch.slice(0, middle))
      await sendBatch(batch.slice(middle))
    }
  }
  try {
    // A queue that cannot be trusted asks for the hub's whole document, whatever revision the phone holds.
    const fetched = await port.fetch(pair, wasDirty ? 0 : progress.rev)
    takes = fetched.takes ?? FIRST_OP_KINDS
    if (!fetched.notModified || wasDirty) {
      // A hub that has not read the map yet may still hold the old ids: they are moved before the two documents meet.
      const remote = fetched.progress === null ? emptyProgress(pair, now) : asSeenFrom(applyIdMap(fetched.progress, idMapOf(pair)), progress)
      progress = fetched.progress === null ? progress : adoptRemote(progress, remote, outbox)
      outbox = withKeptDatedOps(outbox, diffOps(remote, progress, newId), newId)
    }
    // An operation of a kind this hub does not take is neither sent nor dropped: it waits for a hub that takes it.
    while (sendable().length > 0) await sendBatch(takeBatch(sendable()).batch)
    return result(null)
  } catch (error) {
    return result(error)
  }
}
