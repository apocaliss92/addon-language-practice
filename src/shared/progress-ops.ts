/**
 * Changes to a progress travel as small operations, never as the whole document: one lesson record, a
 * few hundred cards, a few days, one settings change. Every operation carries an id and every kind merges
 * with a rule that is idempotent, so a retry after a lost answer changes nothing, and the hub also
 * remembers the ids it applied. A settings operation is the one that is counted: the hub bumps
 * `settingsRev` once for it, in the order the operations arrive, so the phone's clock never decides.
 */
import { z } from 'zod'
import { LevelSchema } from './content-schema.js'
import { applyIdMap, idMapOf } from './id-maps.js'
import { capMistakes, mergeMistake, MistakeSchema, type Mistake } from './mistakes.js'
import { isDictionaryId } from './dictionary/ids.js'
import { boundWords, mergeWord, StoredWordSchema, type StoredWord } from './dictionary/review-words.js'
import { mergeNotes, NoteSchema, type Note } from './notes.js'
import { clampStories, mergeStories, StoryRecordSchema } from './story-progress.js'
import { dayKey } from './time-zone.js'
import {
  ACTIVITIES,
  ActivitiesSchema,
  activitiesFrom,
  DaySchema,
  GuessWordsSchema,
  guessWordsOf,
  IdSchema,
  laterCard,
  LessonRecordSchema,
  mergeLessonRecords,
  normalizeDaily,
  normalizeDays,
  ReminderSchema,
  ReviewMinutesSchema,
  StoredCardSchema,
  type Progress,
  type StoredCard,
} from './progress.js'

/** Bounds on one operation, so a batch of them stays far below the route's body cap. */
export const MAX_CARDS_PER_OP = 200
export const MAX_DAYS_PER_OP = 60
export const MAX_MISTAKES_PER_OP = 50
export const MAX_WORDS_PER_OP = 50
export const MAX_NOTES_PER_OP = 50
export const MAX_STORIES_PER_OP = 50
export const MAX_OPS_PER_BATCH = 100
/** The hub remembers this many applied operation ids per document. */
export const APPLIED_IDS_KEPT = 300

const OpIdSchema = z.string().min(1).max(64)

export const ProgressOpSchema = z.discriminatedUnion('op', [
  z.object({ op: z.literal('lesson'), id: OpIdSchema, lessonId: IdSchema, record: LessonRecordSchema }),
  z.object({ op: z.literal('cards'), id: OpIdSchema, cards: z.record(IdSchema, StoredCardSchema).refine((c) => Object.keys(c).length <= MAX_CARDS_PER_OP, 'too many cards') }),
  z.object({ op: z.literal('days'), id: OpIdSchema, days: z.array(DaySchema).max(MAX_DAYS_PER_OP) }),
  z.object({ op: z.literal('daily'), id: OpIdSchema, day: DaySchema, blocks: z.array(IdSchema).max(50) }),
  z.object({ op: z.literal('mistakes'), id: OpIdSchema, entries: z.record(IdSchema, MistakeSchema).refine((e) => Object.keys(e).length <= MAX_MISTAKES_PER_OP, 'too many mistakes') }),
  /** Dictionary words put in review: per dictionary id, what the card shows. */
  z.object({
    op: z.literal('words'),
    id: OpIdSchema,
    words: z.record(IdSchema.refine(isDictionaryId, 'a dictionary word id'), StoredWordSchema).refine((w) => Object.keys(w).length <= MAX_WORDS_PER_OP, 'too many words'),
  }),
  /** Notes the learner wrote or took away, by item id. */
  z.object({ op: z.literal('notes'), id: OpIdSchema, notes: z.record(IdSchema, NoteSchema).refine((n) => Object.keys(n).length <= MAX_NOTES_PER_OP, 'too many notes') }),
  z.object({ op: z.literal('stories'), id: OpIdSchema, stories: z.record(IdSchema, StoryRecordSchema).refine((s) => Object.keys(s).length <= MAX_STORIES_PER_OP, 'too many stories') }),
  z.object({
    op: z.literal('settings'),
    id: OpIdSchema,
    /** The `settingsRev` the author held when it made the change: an op older than the hub's revision is a replay and changes nothing. */
    basedOn: z.number().int().min(0),
    level: LevelSchema.nullable().optional(),
    reminder: ReminderSchema.optional(),
    /** How many words the reminder asks. An app from before the setting does not say, and the hub's value stays. */
    guessWords: GuessWordsSchema.optional(),
    reviewMinutes: ReviewMinutesSchema.optional(),
    activities: ActivitiesSchema.optional(),
    /** How many activities the author knew; an older app does not say, and its list leaves the newer ones as they are. */
    activitiesKnown: z.number().int().min(0).optional(),
  }),
])
export type ProgressOp = z.infer<typeof ProgressOpSchema>
export type OpKind = ProgressOp['op']

/** The kinds a hub took before it began to say which ones it takes: what a hub that says nothing is sent. */
export const FIRST_OP_KINDS: readonly OpKind[] = ['lesson', 'cards', 'days', 'daily', 'mistakes', 'words', 'settings']

/** The kinds this version takes, as a hub says with every answer about a pair's progress. */
export const OP_KINDS: readonly OpKind[] = [...FIRST_OP_KINDS, 'notes', 'stories']

export const OpBatchSchema = z.object({ ops: z.array(ProgressOpSchema).max(MAX_OPS_PER_BATCH) })
export type OpBatch = z.infer<typeof OpBatchSchema>

/** What the hub answers to a batch: the revisions and the settings, never the whole document. */
export const AckSchema = z.object({
  rev: z.number().int().min(0),
  /** How many operations of the batch were new to the hub (the others were retries). */
  applied: z.number().int().min(0),
  settings: z.object({
    settingsRev: z.number().int().min(0),
    level: LevelSchema.nullable(),
    reminder: ReminderSchema,
    /** How many words the reminder asks (absent from an older hub: the phone keeps its own). */
    guessWords: GuessWordsSchema.optional(),
    reviewMinutes: ReviewMinutesSchema,
    activities: ActivitiesSchema,
    /** How many activities the hub knows (absent from an older hub). */
    activitiesKnown: z.number().int().min(0).optional(),
  }),
  /**
   * The words of the batch as the hub holds them now, with the hub's dates. The phone takes them in place
   * of its own: a date its clock put in the future must not outlive the answer. A hub that does not send
   * the field leaves the phone's words as they are.
   */
  words: z.record(z.string(), StoredWordSchema).default({}),
  /** The notes of the batch as the hub holds them now, for the same reason. */
  notes: z.record(z.string(), NoteSchema).default({}),
})
export type Ack = z.infer<typeof AckSchema>

export function ackOf(progress: Progress, applied: number, ops: readonly ProgressOp[] = []): Ack {
  const heldOf = <T>(held: Readonly<Record<string, T>>, ids: readonly string[]): Record<string, T> => {
    const out: Record<string, T> = {}
    for (const id of ids) {
      const entry = held[id]
      if (entry !== undefined) out[id] = entry
    }
    return out
  }
  return {
    words: heldOf(progress.words, ops.flatMap((op) => (op.op === 'words' ? Object.keys(op.words) : []))),
    notes: heldOf(progress.notes, ops.flatMap((op) => (op.op === 'notes' ? Object.keys(op.notes) : []))),
    rev: progress.rev,
    applied,
    settings: {
      settingsRev: progress.settingsRev,
      level: progress.level,
      reminder: progress.reminder,
      guessWords: guessWordsOf(progress),
      reviewMinutes: progress.reviewMinutes,
      activities: progress.activities,
      activitiesKnown: ACTIVITIES.length,
    },
  }
}

function applyOne(progress: Progress, op: ProgressOp): Progress {
  switch (op.op) {
    case 'lesson': {
      const previous = progress.completed[op.lessonId]
      const record = previous === undefined ? op.record : mergeLessonRecords(previous, op.record)
      return { ...progress, completed: { ...progress.completed, [op.lessonId]: record } }
    }
    case 'cards': {
      const cards: Record<string, StoredCard> = { ...progress.cards }
      for (const [id, card] of Object.entries(op.cards)) {
        const have = cards[id]
        cards[id] = have === undefined ? card : laterCard(have, card)
      }
      return { ...progress, cards }
    }
    case 'days':
      return { ...progress, days: normalizeDays([...progress.days, ...op.days]) }
    case 'daily':
      return { ...progress, daily: normalizeDaily({ ...progress.daily, [op.day]: [...(progress.daily[op.day] ?? []), ...op.blocks] }) }
    case 'mistakes': {
      const entries: Record<string, Mistake> = { ...progress.mistakes }
      for (const [id, entry] of Object.entries(op.entries)) {
        const have = entries[id]
        entries[id] = have === undefined ? entry : mergeMistake(have, entry)
      }
      return { ...progress, mistakes: capMistakes(entries) }
    }
    case 'words': {
      const words: Record<string, StoredWord> = { ...progress.words }
      for (const [id, word] of Object.entries(op.words)) {
        const have = words[id]
        words[id] = have === undefined ? word : mergeWord(have, word)
      }
      const bounded = boundWords(words, progress.cards)
      return { ...progress, words: bounded.words, cards: bounded.cards }
    }
    case 'notes':
      return { ...progress, notes: mergeNotes(progress.notes, op.notes) }
    case 'stories':
      return { ...progress, stories: mergeStories(progress.stories, op.stories) }
    case 'settings': {
      const guessWords = op.guessWords ?? progress.guessWords
      return {
        ...progress,
        level: op.level === undefined ? progress.level : op.level,
        reminder: op.reminder ?? progress.reminder,
        ...(guessWords === undefined ? {} : { guessWords }),
        reviewMinutes: op.reviewMinutes ?? progress.reviewMinutes,
        activities: op.activities === undefined ? progress.activities : activitiesFrom(op.activities, op.activitiesKnown, progress.activities),
        settingsRev: progress.settingsRev + 1,
      }
    }
  }
}

export interface Applied {
  readonly progress: Progress
  /** The ids remembered after this batch, oldest first. */
  readonly appliedIds: readonly string[]
  /** How many operations changed something. */
  readonly applied: number
}

/** The latest local day any time zone can be in (UTC+14): a day after it is the future whatever the author's zone. */
export const MAX_ZONE_AHEAD_MS = 14 * 3_600_000

/**
 * A client's times are never trusted past the hub's own clock. A card reviewed "in the future" is
 * treated as reviewed now with its interval kept; a practised day later than the day it already is
 * somewhere on Earth is dropped. A day that is "tomorrow" only because the learner's zone is ahead of
 * UTC (up to UTC+14) is accepted: it is today for them.
 */
export function clampOp(op: ProgressOp, now: Date): ProgressOp | null {
  const latestDay = dayKey(new Date(now.getTime() + MAX_ZONE_AHEAD_MS), 'UTC')
  switch (op.op) {
    case 'cards': {
      const cards: Record<string, StoredCard> = {}
      for (const [id, card] of Object.entries(op.cards)) {
        const reviewed = card.lastReview === null ? null : Date.parse(card.lastReview)
        const due = Date.parse(card.due)
        if (reviewed !== null && reviewed > now.getTime()) {
          cards[id] = { ...card, lastReview: now.toISOString(), due: new Date(now.getTime() + Math.max(0, due - reviewed)).toISOString() }
        } else if (reviewed === null && due > now.getTime()) {
          cards[id] = { ...card, due: now.toISOString() }
        } else {
          cards[id] = card
        }
      }
      return { ...op, cards }
    }
    case 'days': {
      const days = op.days.filter((day) => day <= latestDay)
      return days.length === 0 ? null : { ...op, days }
    }
    case 'daily':
      return op.day > latestDay ? null : op
    case 'mistakes': {
      const entries: Record<string, Mistake> = {}
      for (const [id, entry] of Object.entries(op.entries)) {
        entries[id] = entry.day > latestDay || entry.last > latestDay ? { ...entry, day: dayKey(now, 'UTC'), last: dayKey(now, 'UTC') } : entry
      }
      return { ...op, entries }
    }
    case 'words': {
      const words: Record<string, StoredWord> = {}
      for (const [id, word] of Object.entries(op.words)) words[id] = word.at > now.toISOString() ? { ...word, at: now.toISOString() } : word
      return { ...op, words }
    }
    case 'notes': {
      const notes: Record<string, Note> = {}
      for (const [id, note] of Object.entries(op.notes)) notes[id] = note.at > now.toISOString() ? { ...note, at: now.toISOString() } : note
      return { ...op, notes }
    }
    case 'stories':
      return { ...op, stories: clampStories(op.stories, now) }
    case 'lesson':
      return op.record.at > now.toISOString() ? { ...op, record: { ...op.record, at: now.toISOString() } } : op
    case 'settings':
      return op
  }
}

/**
 * Applies a batch. An operation whose id is already in `appliedIds` is skipped, so a retry changes
 * nothing; a settings operation based on an older revision than the hub's at the start of the batch is a
 * replay (its id fell out of the remembered window) and is skipped too. The document revision moves once
 * per batch that changed anything.
 */
export function applyOps(progress: Progress, ops: readonly ProgressOp[], appliedIds: readonly string[], now: Date): Applied {
  const seen = new Set(appliedIds)
  const idMap = idMapOf(progress.pair)
  let next = progress
  let applied = 0
  const remembered = [...appliedIds]
  for (const incoming of ops) {
    if (seen.has(incoming.id)) continue
    seen.add(incoming.id)
    remembered.push(incoming.id)
    if (incoming.op === 'settings' && incoming.basedOn < progress.settingsRev) continue
    const op = clampOp(incoming, now)
    if (op === null) continue
    // An operation queued before the content moved to new ids lands on the new ones.
    next = applyIdMap(applyOne(next, op), idMap)
    applied += 1
  }
  const kept = remembered.slice(-APPLIED_IDS_KEPT)
  if (applied === 0) return { progress, appliedIds: kept, applied: 0 }
  return { progress: { ...next, rev: next.rev + 1, updatedAt: now.toISOString() }, appliedIds: kept, applied }
}

function chunks<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

/**
 * The operations that take `before` to `after` (what changed locally, or what a copy has that the hub
 * lacks). `newId` hands out the ids.
 */
export function diffOps(before: Progress, after: Progress, newId: () => string): ProgressOp[] {
  const ops: ProgressOp[] = []
  for (const [lessonId, record] of Object.entries(after.completed)) {
    if (JSON.stringify(before.completed[lessonId]) !== JSON.stringify(record)) ops.push({ op: 'lesson', id: newId(), lessonId, record })
  }
  const changedCards = Object.entries(after.cards).filter(([id, card]) => JSON.stringify(before.cards[id]) !== JSON.stringify(card))
  for (const group of chunks(changedCards, MAX_CARDS_PER_OP)) ops.push({ op: 'cards', id: newId(), cards: Object.fromEntries(group) })
  const known = new Set(before.days)
  for (const group of chunks(after.days.filter((day) => !known.has(day)), MAX_DAYS_PER_OP)) ops.push({ op: 'days', id: newId(), days: group })
  for (const [day, blocks] of Object.entries(after.daily)) {
    const have = new Set(before.daily[day] ?? [])
    const fresh = blocks.filter((b) => !have.has(b))
    if (fresh.length > 0) ops.push({ op: 'daily', id: newId(), day, blocks: fresh })
  }
  const changedMistakes = Object.entries(after.mistakes).filter(([id, entry]) => JSON.stringify(before.mistakes[id]) !== JSON.stringify(entry))
  for (const group of chunks(changedMistakes, MAX_MISTAKES_PER_OP)) ops.push({ op: 'mistakes', id: newId(), entries: Object.fromEntries(group) })
  const changedWords = Object.entries(after.words).filter(([id, word]) => JSON.stringify(before.words[id]) !== JSON.stringify(word))
  for (const group of chunks(changedWords, MAX_WORDS_PER_OP)) ops.push({ op: 'words', id: newId(), words: Object.fromEntries(group) })
  const changedNotes = Object.entries(after.notes).filter(([id, note]) => JSON.stringify(before.notes[id]) !== JSON.stringify(note))
  for (const group of chunks(changedNotes, MAX_NOTES_PER_OP)) ops.push({ op: 'notes', id: newId(), notes: Object.fromEntries(group) })
  const changedStories = Object.entries(after.stories).filter(([id, record]) => JSON.stringify(before.stories[id]) !== JSON.stringify(record))
  for (const group of chunks(changedStories, MAX_STORIES_PER_OP)) ops.push({ op: 'stories', id: newId(), stories: Object.fromEntries(group) })
  const level = JSON.stringify(before.level) !== JSON.stringify(after.level)
  const reminder = JSON.stringify(before.reminder) !== JSON.stringify(after.reminder)
  const reviewMinutes = before.reviewMinutes !== after.reviewMinutes
  const activities = JSON.stringify(before.activities) !== JSON.stringify(after.activities)
  const guessWords = after.guessWords !== undefined && before.guessWords !== after.guessWords
  if (level || reminder || reviewMinutes || activities || guessWords) {
    ops.push({
      op: 'settings',
      id: newId(),
      basedOn: after.settingsRev,
      ...(level ? { level: after.level } : {}),
      ...(reminder ? { reminder: after.reminder } : {}),
      ...(guessWords ? { guessWords: after.guessWords } : {}),
      ...(reviewMinutes ? { reviewMinutes: after.reviewMinutes } : {}),
      ...(activities ? { activities: after.activities, activitiesKnown: ACTIVITIES.length } : {}),
    })
  }
  return ops
}
