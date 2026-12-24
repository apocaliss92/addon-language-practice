/**
 * The phone's side of keeping its progress and the hub's the same, as pure logic over a small port so the
 * app and the specs run the same code. The phone is the first copy: a change is applied locally at once and
 * queued as operations (`outbox`, kept on the phone so it survives a restart and being offline). A sync
 * reads the hub's document, merges it in, replaces the queue with exactly what the hub still lacks (so a
 * retry whose answer was lost sends nothing twice, and a copy that was never uploaded catches up), and
 * sends the queue in bounded batches.
 */
import { applyIdMap, applyIdMapToOps, idMapOf } from './id-maps.js'
import { emptyProgress, mergeLessonRecords, mergeProgress, type LessonRecord, type Progress, type StoredCard } from './progress.js'
import { mergeMistake, type Mistake } from './mistakes.js'
import { mergeStories, type StoryRecords } from './story-progress.js'
import { mergeWord, type StoredWord } from './dictionary/review-words.js'
import { MAX_CARDS_PER_OP, MAX_DAYS_PER_OP, MAX_MISTAKES_PER_OP, MAX_OPS_PER_BATCH, MAX_STORIES_PER_OP, MAX_WORDS_PER_OP, diffOps, type Ack, type ProgressOp } from './progress-ops.js'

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
  const words = new Map<string, StoredWord>()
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
    } else if (op.op === 'words') {
      for (const [id, word] of Object.entries(op.words)) {
        const have = words.get(id)
        words.set(id, have === undefined ? word : mergeWord(have, word))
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
  // Squeezed to one operation, but for a lone one that still says the same: that one may already be on the hub.
  const queuedWords = outbox.filter((op) => op.op === 'words')
  out.push(...wordOps(queuedWords.length === 1 ? queuedWords : [], words, newId))
  return coalesceSettings([...out, ...outbox.filter((op) => op.op === 'settings')])
}

/**
 * The operations that carry `words`. One already in the queue whose words are all still what is to be
 * sent stays as it is, id included: the hub may have taken it without the phone hearing the answer, and
 * under a new id it would be dated again, after whatever the others did in between.
 */
function wordOps(queued: readonly ProgressOp[], words: ReadonlyMap<string, StoredWord>, newId: () => string): ProgressOp[] {
  const left = new Map(words)
  const out: ProgressOp[] = []
  for (const op of queued) {
    if (op.op !== 'words') continue
    const entries = Object.entries(op.words)
    if (entries.length === 0 || !entries.every(([id, word]) => left.has(id) && JSON.stringify(left.get(id)) === JSON.stringify(word))) continue
    out.push(op)
    for (const [id] of entries) left.delete(id)
  }
  const rest = [...left]
  for (let i = 0; i < rest.length; i += MAX_WORDS_PER_OP) out.push({ op: 'words', id: newId(), words: Object.fromEntries(rest.slice(i, i + MAX_WORDS_PER_OP)) })
  return out
}

/** A queue made again from the two documents, with the word operations of the old queue that still say the same. */
function withKeptWordOps(previous: readonly ProgressOp[], next: readonly ProgressOp[], newId: () => string): ProgressOp[] {
  const words = new Map<string, StoredWord>()
  for (const op of next) if (op.op === 'words') for (const [id, word] of Object.entries(op.words)) words.set(id, word)
  return [...next.filter((op) => op.op !== 'words'), ...wordOps(previous, words, newId)]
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
  const dated = withHubWords(settled, ack, outbox)
  return ours ? { ...dated, rev: ack.rev } : dated
}

/** The acknowledged words as the hub holds them, date included; a word with a change still waiting keeps the phone's. */
function withHubWords(progress: Progress, ack: Ack, outbox: readonly ProgressOp[]): Progress {
  const waiting = new Set(outbox.flatMap((op) => (op.op === 'words' ? Object.keys(op.words) : [])))
  const taken = Object.entries(ack.words).filter(([id, word]) => !waiting.has(id) && JSON.stringify(progress.words[id]) !== JSON.stringify(word))
  return taken.length === 0 ? progress : { ...progress, words: { ...progress.words, ...Object.fromEntries(taken) } }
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
  const result = (error: unknown): SyncResult => {
    // Only a clean, whole pass clears the flag. A refused operation is dropped for good, so after a clean pass nothing is left to retry.
    const dirty = error !== null && (wasDirty || refused.length > 0)
    return { state: { progress, outbox, ...(dirty ? { dirty: true } : {}) }, error, rejected: refused.length, refused }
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
    if (!fetched.notModified || wasDirty) {
      // A hub that has not read the map yet may still hold the old ids: they are moved before the two documents meet.
      const remote = fetched.progress === null ? emptyProgress(pair, now) : applyIdMap(fetched.progress, idMapOf(pair))
      progress = fetched.progress === null ? progress : adoptRemote(progress, remote, outbox)
      outbox = withKeptWordOps(outbox, diffOps(remote, progress, newId), newId)
    }
    while (outbox.length > 0) await sendBatch(takeBatch(outbox).batch)
    return result(null)
  } catch (error) {
    return result(error)
  }
}
