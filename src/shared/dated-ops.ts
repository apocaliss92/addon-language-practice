/**
 * The queue's operations for the two lists whose entries carry a date the hub may correct: the dictionary
 * words and the notes. Both are squeezed to the last state of each entry, and both keep an operation the hub
 * may already have taken as it is, id included: under a new id it would be dated again, after whatever the
 * others did in between.
 */
import { mergeWord, type StoredWord } from './dictionary/review-words.js'
import { mergeNote, type Note } from './notes.js'
import { MAX_NOTES_PER_OP, MAX_WORDS_PER_OP, type Ack, type ProgressOp } from './progress-ops.js'
import type { Progress } from './progress.js'

interface DatedKind<T> {
  /** The entries an operation of this kind carries; null for any other operation. */
  readonly entriesOf: (op: ProgressOp) => Readonly<Record<string, T>> | null
  readonly make: (id: string, entries: Readonly<Record<string, T>>) => ProgressOp
  readonly merge: (a: T, b: T) => T
  readonly max: number
}

const WORDS: DatedKind<StoredWord> = {
  entriesOf: (op) => (op.op === 'words' ? op.words : null),
  make: (id, words) => ({ op: 'words', id, words: { ...words } }),
  merge: mergeWord,
  max: MAX_WORDS_PER_OP,
}

const NOTES: DatedKind<Note> = {
  entriesOf: (op) => (op.op === 'notes' ? op.notes : null),
  make: (id, notes) => ({ op: 'notes', id, notes: { ...notes } }),
  merge: mergeNote,
  max: MAX_NOTES_PER_OP,
}

function entriesIn<T>(kind: DatedKind<T>, ops: readonly ProgressOp[]): Map<string, T> {
  const out = new Map<string, T>()
  for (const op of ops) {
    for (const [id, entry] of Object.entries(kind.entriesOf(op) ?? {})) {
      const have = out.get(id)
      out.set(id, have === undefined ? entry : kind.merge(have, entry))
    }
  }
  return out
}

/** The operations that carry `entries`; one of `queued` whose entries are all still what is to be sent stays as it is. */
function opsFor<T>(kind: DatedKind<T>, queued: readonly ProgressOp[], entries: ReadonlyMap<string, T>, newId: () => string): ProgressOp[] {
  const left = new Map(entries)
  const out: ProgressOp[] = []
  for (const op of queued) {
    const carried = Object.entries(kind.entriesOf(op) ?? {})
    if (carried.length === 0 || !carried.every(([id, entry]) => left.has(id) && JSON.stringify(left.get(id)) === JSON.stringify(entry))) continue
    out.push(op)
    for (const [id] of carried) left.delete(id)
  }
  const rest = [...left]
  for (let i = 0; i < rest.length; i += kind.max) out.push(kind.make(newId(), Object.fromEntries(rest.slice(i, i + kind.max))))
  return out
}

function squeezed<T>(kind: DatedKind<T>, outbox: readonly ProgressOp[], newId: () => string): ProgressOp[] {
  const queued = outbox.filter((op) => kind.entriesOf(op) !== null)
  // Squeezed to one operation, but for a lone one that still says the same: that one may already be on the hub.
  return opsFor(kind, queued.length === 1 ? queued : [], entriesIn(kind, queued), newId)
}

/** The dated operations of a queue, squeezed. */
export function squeezedDatedOps(outbox: readonly ProgressOp[], newId: () => string): readonly ProgressOp[] {
  return [...squeezed(WORDS, outbox, newId), ...squeezed(NOTES, outbox, newId)]
}

/** A queue made again from the two documents, with the dated operations of the old queue that still say the same. */
export function withKeptDatedOps(previous: readonly ProgressOp[], next: readonly ProgressOp[], newId: () => string): ProgressOp[] {
  const others = next.filter((op) => WORDS.entriesOf(op) === null && NOTES.entriesOf(op) === null)
  return [...others, ...opsFor(WORDS, previous, entriesIn(WORDS, next), newId), ...opsFor(NOTES, previous, entriesIn(NOTES, next), newId)]
}

/** The acknowledged entries as the hub holds them, date included; one with a change still waiting keeps the phone's. */
function adopted<T>(kind: DatedKind<T>, held: Readonly<Record<string, T>>, acked: Readonly<Record<string, T>>, outbox: readonly ProgressOp[]): Readonly<Record<string, T>> {
  const waiting = entriesIn(kind, outbox)
  const taken = Object.entries(acked).filter(([id, entry]) => !waiting.has(id) && JSON.stringify(held[id]) !== JSON.stringify(entry))
  return taken.length === 0 ? held : { ...held, ...Object.fromEntries(taken) }
}

export function withHubDates(progress: Progress, ack: Ack, outbox: readonly ProgressOp[]): Progress {
  const words = adopted(WORDS, progress.words, ack.words, outbox)
  const notes = adopted(NOTES, progress.notes, ack.notes, outbox)
  return words === progress.words && notes === progress.notes ? progress : { ...progress, words, notes }
}
