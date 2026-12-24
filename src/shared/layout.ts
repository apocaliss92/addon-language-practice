/**
 * How a progress is kept at rest, on the phone and on the hub: a small HEAD (settings, practised days,
 * the daily-review blocks and minutes), the cards in `SHARD_COUNT` card shards and the lesson records in
 * `SHARD_COUNT` lesson shards, each chosen by a stable hash of the record's id. An answer rewrites the head
 * and one shard. The in-memory document and the wire format are still the whole `Progress`; this is only
 * its stored form. Every stored value is plain JSON text.
 */
import { decodeCardShard, encodeCardShard } from './card-codec.js'
import { LessonRecordSchema, type LessonOutcome, type LessonRecord, type Progress, type StoredCard } from './progress.js'
import { readProgress, type DroppedPart, type ReadProgress } from './progress-read.js'
import { SHARD_COUNT, cardItemOf, shardName, shardOf } from './shard.js'
import { FALLBACK_ZONE } from './time-zone.js'

/** The storage keys of one pair. The prefix carries the layout version. */
export interface PairKeys {
  readonly head: string
  readonly outbox: string
  /** Present while the queue cannot be trusted to hold everything the hub lacks (see `SyncState.dirty`). */
  readonly dirty: string
  readonly cards: (shard: number) => string
  readonly lessons: (shard: number) => string
  /** The mistakes list, one value of its own: it changes with answers, and the head would carry it on every write. */
  readonly mistakes: string
  /** The dictionary words in review, one value of its own for the same reason. */
  readonly words: string
  /** The learner's notes on their cards, one value of its own as well. */
  readonly notes: string
  /** The stories read and the place in each. */
  readonly stories: string
  /** Every key a pair can have (heads, outbox and all shards), for removing a pair. */
  readonly all: () => readonly string[]
}

export function keysOf(pair: string): PairKeys {
  const base = `p3:${pair}`
  const cards = (shard: number): string => `${base}:c${shardName(shard)}`
  const lessons = (shard: number): string => `${base}:l${shardName(shard)}`
  const shards = Array.from({ length: SHARD_COUNT }, (_, i) => i)
  const single = [`${base}:head`, `${base}:outbox`, `${base}:dirty`, `${base}:m`, `${base}:w`, `${base}:n`, `${base}:s`]
  return { head: `${base}:head`, outbox: `${base}:outbox`, dirty: `${base}:dirty`, cards, lessons, mistakes: `${base}:m`, words: `${base}:w`, notes: `${base}:n`, stories: `${base}:s`, all: () => [...single, ...shards.map(cards), ...shards.map(lessons)] }
}

const OUTCOME_CODE: Readonly<Record<LessonOutcome, string>> = { right: 'r', wrong: 'w', ungraded: 'u', skipped: 's' }
const OUTCOME_OF: Readonly<Record<string, LessonOutcome>> = { r: 'right', w: 'wrong', u: 'ungraded', s: 'skipped' }

/** Everything of a progress but the cards, the lesson records, the mistakes list, the dictionary words, the notes and the stories. */
export function headOf(progress: Progress): string {
  const { cards: _cards, completed: _completed, mistakes: _mistakes, words: _words, notes: _notes, stories: _stories, ...head } = progress
  return JSON.stringify(head)
}

function encodeLessons(records: Readonly<Record<string, LessonRecord>>): string {
  const out: Record<string, unknown> = {}
  for (const [id, record] of Object.entries(records)) {
    const coded = (outcomes: LessonRecord['outcomes']): Record<string, string> => Object.fromEntries(Object.entries(outcomes).map(([ex, outcome]) => [ex, OUTCOME_CODE[outcome]]))
    out[id] = [record.best, record.at, record.finished ? 1 : 0, record.run, coded(record.outcomes), record.size ?? 0, record.earlier === undefined ? null : record.earlier.map((e) => [e.run, coded(e.outcomes)])]
  }
  return JSON.stringify(out)
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function decodeLessons(text: string): { readonly records: Record<string, LessonRecord>; readonly dropped: number } {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return { records: {}, dropped: 1 }
  }
  if (!isRecord(value)) return { records: {}, dropped: 1 }
  const records: Record<string, LessonRecord> = {}
  let dropped = 0
  for (const [id, tuple] of Object.entries(value)) {
    const [best, at, finished, run, codes, size, earlierRaw] = Array.isArray(tuple) ? tuple : []
    const decoded = (value: unknown): Record<string, LessonOutcome | undefined> | null =>
      isRecord(value) ? Object.fromEntries(Object.entries(value).map(([ex, code]) => [ex, typeof code === 'string' ? OUTCOME_OF[code] : undefined])) : null
    const earlier = Array.isArray(earlierRaw) ? earlierRaw.flatMap((e) => (Array.isArray(e) ? [{ run: e[0], outcomes: decoded(e[1]) }] : [])) : []
    const parsed = LessonRecordSchema.safeParse({ best, at, finished: finished === 1, run, outcomes: decoded(codes), ...(typeof size === 'number' && size > 0 ? { size } : {}), ...(earlier.length === 0 ? {} : { earlier }) })
    if (parsed.success) records[id] = parsed.data
    else dropped += 1
  }
  return { records, dropped }
}

const encodeMistakes = (mistakes: Progress['mistakes']): string | null => (Object.keys(mistakes).length === 0 ? null : JSON.stringify(mistakes))
const encodeStories = (stories: Progress['stories']): string | null => (Object.keys(stories).length === 0 ? null : JSON.stringify(stories))
const encodeWords = (words: Progress['words']): string | null => (Object.keys(words).length === 0 ? null : JSON.stringify(words))
const encodeNotes = (notes: Progress['notes']): string | null => (Object.keys(notes).length === 0 ? null : JSON.stringify(notes))

export interface Layout {
  readonly head: string
  /** Shard number to stored text, only the shards that hold something. */
  readonly cards: ReadonlyMap<number, string>
  readonly lessons: ReadonlyMap<number, string>
  /** The mistakes list, null while there is none. */
  readonly mistakes: string | null
  /** The dictionary words in review, null while there is none. */
  readonly words: string | null
  /** The notes, null while there is none. */
  readonly notes: string | null
  /** The stories, null while none was opened. */
  readonly stories: string | null
}

function group<T>(entries: Readonly<Record<string, T>>, shardOfKey: (id: string) => number): Map<number, Record<string, T>> {
  const out = new Map<number, Record<string, T>>()
  for (const [id, value] of Object.entries(entries)) {
    const shard = shardOfKey(id)
    const bucket = out.get(shard) ?? {}
    bucket[id] = value
    out.set(shard, bucket)
  }
  return out
}

const cardShardOf = (cardId: string): number => shardOf(cardItemOf(cardId))

export function layoutOf(progress: Progress): Layout {
  const cards = new Map([...group(progress.cards, cardShardOf)].map(([shard, bucket]) => [shard, encodeCardShard(bucket)]))
  const lessons = new Map([...group(progress.completed, shardOf)].map(([shard, bucket]) => [shard, encodeLessons(bucket)]))
  return { head: headOf(progress), cards, lessons, mistakes: encodeMistakes(progress.mistakes), words: encodeWords(progress.words), notes: encodeNotes(progress.notes), stories: encodeStories(progress.stories) }
}

/**
 * The stored texts of one pair, each under its own name. Every part is named at every call: two texts of the
 * same type can then never change places, and a part added later is asked of every caller by the compiler.
 */
export interface StoredTexts {
  readonly head: string
  readonly cards: readonly string[]
  readonly lessons: readonly string[]
  /** Null while there is none; so are the two below. */
  readonly mistakes: string | null
  readonly words: string | null
  readonly notes: string | null
  readonly stories: string | null
}

/** A layout as the texts `assemble` reads. */
export const textsOf = (layout: Layout): StoredTexts => ({ head: layout.head, cards: [...layout.cards.values()], lessons: [...layout.lessons.values()], mistakes: layout.mistakes, words: layout.words, notes: layout.notes, stories: layout.stories })

/**
 * What a stored pair reads as: the head, then every card and lesson shard found. A part that cannot be
 * read is left out and named in `dropped`; `null` only when the head itself is unreadable.
 */
export function assemble(pair: string, texts: StoredTexts, now: Date, deviceZone: string = FALLBACK_ZONE): ReadProgress | null {
  const { head, cards: cardTexts, lessons: lessonTexts, mistakes: mistakesText, words: wordsText, notes: notesText, stories: storiesText } = texts
  let headValue: unknown
  try {
    headValue = JSON.parse(head)
  } catch {
    return null
  }
  if (!isRecord(headValue)) return null
  const dropped: DroppedPart[] = []
  const cards: Record<string, StoredCard> = {}
  let badCards = 0
  for (const text of cardTexts) {
    const decoded = decodeCardShard(text)
    Object.assign(cards, decoded.cards)
    badCards += decoded.dropped
  }
  const completed: Record<string, LessonRecord> = {}
  let badLessons = 0
  for (const text of lessonTexts) {
    const decoded = decodeLessons(text)
    Object.assign(completed, decoded.records)
    badLessons += decoded.dropped
  }
  if (badCards > 0) dropped.push({ part: 'card-shards', count: badCards })
  if (badLessons > 0) dropped.push({ part: 'lesson-shards', count: badLessons })
  const parsed = (text: string | null, part: string): unknown => {
    if (text === null) return undefined
    try {
      return JSON.parse(text)
    } catch {
      dropped.push({ part, count: 1 })
      return undefined
    }
  }
  const mistakes = parsed(mistakesText, 'mistakes')
  const words = parsed(wordsText, 'words')
  const notes = parsed(notesText, 'notes')
  const stories = parsed(storiesText, 'stories')
  const read = readProgress({ ...headValue, cards, completed, mistakes, words, notes, stories }, pair, now, deviceZone)
  return read === null ? null : { ...read, dropped: [...dropped, ...read.dropped] }
}

/**
 * The stored values a change from `before` to `after` has to write: the head when it changed, and only
 * the shards that hold a changed record. `null` means "remove this key" (the shard became empty). With no
 * `before` (a first write) everything that exists is written.
 */
export function valuesToWrite(before: Progress | null, after: Progress): Map<string, string | null> {
  const keys = keysOf(after.pair)
  const writes = new Map<string, string | null>()
  const head = headOf(after)
  if (before === null || headOf(before) !== head) writes.set(keys.head, head)
  const cardShards = new Set<number>()
  const lessonShards = new Set<number>()
  const changed = <T>(a: Readonly<Record<string, T>>, b: Readonly<Record<string, T>>, into: Set<number>, shardOfKey: (id: string) => number): void => {
    for (const id of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (a[id] !== b[id] && JSON.stringify(a[id]) !== JSON.stringify(b[id])) into.add(shardOfKey(id))
    }
  }
  changed(before?.cards ?? {}, after.cards, cardShards, cardShardOf)
  changed(before?.completed ?? {}, after.completed, lessonShards, shardOf)
  const mistakes = encodeMistakes(after.mistakes)
  if (before === null ? mistakes !== null : encodeMistakes(before.mistakes) !== mistakes) writes.set(keys.mistakes, mistakes)
  const words = encodeWords(after.words)
  if (before === null ? words !== null : encodeWords(before.words) !== words) writes.set(keys.words, words)
  const notes = encodeNotes(after.notes)
  if (before === null ? notes !== null : encodeNotes(before.notes) !== notes) writes.set(keys.notes, notes)
  const stories = encodeStories(after.stories)
  if (before === null ? stories !== null : encodeStories(before.stories) !== stories) writes.set(keys.stories, stories)
  for (const shard of cardShards) {
    const bucket = Object.fromEntries(Object.entries(after.cards).filter(([id]) => cardShardOf(id) === shard))
    writes.set(keys.cards(shard), Object.keys(bucket).length === 0 ? null : encodeCardShard(bucket))
  }
  for (const shard of lessonShards) {
    const bucket = Object.fromEntries(Object.entries(after.completed).filter(([id]) => shardOf(id) === shard))
    writes.set(keys.lessons(shard), Object.keys(bucket).length === 0 ? null : encodeLessons(bucket))
  }
  return writes
}
