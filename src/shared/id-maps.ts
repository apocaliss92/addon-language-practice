/**
 * Progress written against the ids of an older content version is moved once to the new ids. The map is
 * committed with the content (`content/<pair>/id-map.json`, checked by the validator against the live
 * ids) and applied wherever a stored progress is read, so a phone, the hub's store and a merge all see
 * the same new ids. A chain of renames is followed to its end in one application, so applying a map twice
 * changes nothing.
 */
import { CatalogSchema, IdMapSchema, type IdMap } from './content/catalog.js'
import { readContent } from './content/read.js'
import { mergeMistake, type Mistake, type Mistakes } from './mistakes.js'
import { renamedNotes } from './notes.js'
import type { ProgressOp } from './progress-ops.js'
import { laterCard, lessonScoreOf, mergeLessonRecords, mergeOutcomes, type LessonRecord, type Progress, type StoredCard } from './progress.js'

/**
 * The maps of the content in hand, by pair. Nothing is listed here by hand: a pair's map is whatever its
 * `id-map.json` says, loaded from the content (`loadIdMaps`) by whoever reads the content - the hub from its
 * built content at start, the phone from the hub when it reads the catalog.
 */
const MAPS = new Map<string, IdMap>()

/** The card an item is first learned as. */
export const recogniseCard = (itemId: string): string => `${itemId}:recognise`

export function idMapOf(pair: string): IdMap | null {
  return MAPS.get(pair) ?? null
}

/** Sets the map of a pair (null removes it). The content loaders call this; a spec may too. */
export function registerIdMap(pair: string, map: IdMap | null): void {
  if (map === null) MAPS.delete(pair)
  else MAPS.set(pair, map)
}

/** The pairs the catalog lists, in order, each once; or why the catalog could not be read. */
export function readCatalogPairs(raw: unknown): { readonly pairs: readonly string[]; readonly failure: string | null } {
  const read = readContent(CatalogSchema, raw)
  if (!read.ok) return { pairs: [], failure: read.reason === 'needs-newer-app' ? `written for a newer app (schema ${read.found})` : read.message }
  return { pairs: [...new Set([...read.value.levels.map((l) => l.pair), ...read.value.placements.map((p) => p.pair)])], failure: null }
}

/** The pairs the catalog lists, none when it cannot be read (use `readCatalogPairs` to know why). */
export const pairsOfCatalog = (raw: unknown): readonly string[] => readCatalogPairs(raw).pairs

/** Why one pair's map is not in use. A pair with no `id-map.json` is not a failure: it has nothing to move. */
export interface IdMapFailure {
  readonly pair: string
  readonly message: string
}

/** What `loadIdMaps` found: the maps it could not use, and the pairs that have none (normal: a pair without renames). */
export interface IdMapLoad {
  readonly failures: readonly IdMapFailure[]
  readonly absent: readonly string[]
}

/**
 * Reads `<pair>/id-map.json` for each pair through `read` (a path of the built content to its text, or null
 * when there is no such file) and registers what parses. A map that cannot be read is reported and left
 * unregistered, so progress is never moved by half a map.
 */
export async function loadIdMaps(pairs: readonly string[], read: (path: string) => Promise<string | null>): Promise<IdMapLoad> {
  const failures: IdMapFailure[] = []
  const absent: string[] = []
  for (const pair of pairs) {
    try {
      const text = await read(`${pair}/id-map.json`)
      if (text === null) {
        registerIdMap(pair, null)
        absent.push(pair)
        continue
      }
      const parsed = readContent(IdMapSchema, JSON.parse(text))
      if (parsed.ok) registerIdMap(pair, parsed.value)
      else failures.push({ pair, message: parsed.reason === 'needs-newer-app' ? 'written for a newer app' : parsed.message })
    } catch (error) {
      failures.push({ pair, message: error instanceof Error ? error.message : 'unreadable' })
    }
  }
  return { failures, absent }
}

/**
 * Where an id ends up: every step of a chain is followed (`hund` to `hunde` to `hundee` is `hundee` at once),
 * itself when the map does not know it, `null` when a step has no counterpart. A cycle stops where it
 * closes, so applying a map twice never changes a result.
 */
function settled(table: Readonly<Record<string, string | null>>, id: string): string | null {
  const seen = new Set<string>()
  let current = id
  while (Object.hasOwn(table, current) && !seen.has(current)) {
    seen.add(current)
    const to = table[current]
    if (to === null || to === undefined) return null
    current = to
  }
  return current
}

/** A moved id, itself when the map does not know it, `null` when its counterpart is gone. `wrap` shapes an id the map DID move. */
function moved(table: Readonly<Record<string, string | null>>, id: string, wrap: (id: string) => string = (x) => x): string | null {
  const to = settled(table, id)
  return to === null ? null : to === id ? id : wrap(to)
}

/**
 * The exercises a lesson had in the old content: the old ids whose new id is `<new lesson id>-<name>` (the
 * convention every exercise id of the content follows).
 */
function oldExercisesOf(map: IdMap, newLessonId: string): readonly string[] {
  return Object.entries(map.exercises).filter(([, next]) => next !== null && next.startsWith(`${newLessonId}-`)).map(([old]) => old)
}

/**
 * A lesson of the old content whose every exercise was answered is a finished lesson: the old content set
 * `finished` only on a repeat. It moves as finished with its old score, and its run starts again empty,
 * because the new lesson has more exercises than the answers it could carry over.
 */
function finishedInOldContent(progress: Progress, record: LessonRecord, map: IdMap, newLessonId: string): LessonRecord | null {
  const old = oldExercisesOf(map, newLessonId)
  if (record.finished || old.length === 0 || !old.every((id) => record.outcomes[id] !== undefined)) return null
  // The score of the whole old lesson: its earlier runs and the current one, read the way every reader reads it.
  const best = lessonScoreOf({ ...progress, completed: { [newLessonId]: record } }, newLessonId, old)
  const { earlier: _folded, ...rest } = record
  return { ...rest, best, finished: true, run: record.run + 1, outcomes: {} }
}

/** The outcomes of one run under the new exercise ids; two old exercises that become one keep the stronger outcome of the two. */
function renamedOutcomes(map: IdMap, outcomes: LessonRecord['outcomes']): LessonRecord['outcomes'] {
  const out: Record<string, LessonRecord['outcomes'][string]> = {}
  for (const [exerciseId, outcome] of Object.entries(outcomes)) {
    const next = moved(map.exercises, exerciseId)
    if (next !== null) mergeOutcomes(out, { [next]: outcome })
  }
  return out
}

/** A record under the new ids: the current run and every earlier run. */
function renamedRecord(map: IdMap, record: LessonRecord): LessonRecord {
  const earlier = (record.earlier ?? []).map((e) => ({ run: e.run, outcomes: renamedOutcomes(map, e.outcomes) }))
  const { earlier: _old, ...rest } = record
  return { ...rest, outcomes: renamedOutcomes(map, record.outcomes), ...(earlier.length === 0 ? {} : { earlier }) }
}

/** The card a stored card becomes: through the word map, then its item through the renames, whatever its facet. `null` when its counterpart is gone. */
function cardTarget(map: IdMap, cardId: string): string | null {
  const viaWords = moved(map.words, cardId, recogniseCard)
  if (viaWords === null) return null
  const at = viaWords.indexOf(':')
  if (at === -1) return viaWords
  const item = settled(map.renames ?? {}, viaWords.slice(0, at))
  return `${item ?? viaWords.slice(0, at)}${viaWords.slice(at)}`
}

/** The item a stored item id becomes; the id itself when the renames do not know it. */
const itemTarget = (map: IdMap, itemId: string): string => settled(map.renames ?? {}, itemId) ?? itemId

/** The mistakes under the new exercise ids; two that become one keep the later wrong answer. */
function renamedMistakes(map: IdMap, entries: Mistakes): Mistakes {
  const out: Record<string, Mistake> = {}
  for (const [exerciseId, entry] of Object.entries(entries)) {
    const next = moved(map.exercises, exerciseId)
    if (next === null) continue
    const have = out[next]
    out[next] = have === undefined ? entry : mergeMistake(have, entry)
  }
  return out
}

export function applyIdMap(progress: Progress, map: IdMap | null): Progress {
  if (map === null) return progress
  const completed: Record<string, LessonRecord> = {}
  for (const [lessonId, record] of Object.entries(progress.completed)) {
    const id = moved(map.lessons, lessonId)
    if (id === null) continue
    const renamed: LessonRecord = finishedInOldContent(progress, record, map, id) ?? renamedRecord(map, record)
    const have = completed[id]
    completed[id] = have === undefined ? renamed : mergeLessonRecords(have, renamed)
  }
  const cards: Record<string, StoredCard> = {}
  for (const [cardId, card] of Object.entries(progress.cards)) {
    const id = cardTarget(map, cardId)
    if (id === null) continue
    const have = cards[id]
    cards[id] = have === undefined ? card : laterCard(have, card)
  }
  return { ...progress, completed, cards, mistakes: renamedMistakes(map, progress.mistakes), notes: renamedNotes(progress.notes, (id) => itemTarget(map, id)) }
}

/**
 * Queued operations under the new ids, the way `applyIdMap` moves a document: a lesson op by its lesson and
 * every run of its record, a cards op by its cards. An op whose counterpart is gone is dropped; two that
 * land on one id are merged by the caller's coalescing, which is order-independent.
 */
export function applyIdMapToOps(ops: readonly ProgressOp[], map: IdMap | null): readonly ProgressOp[] {
  if (map === null) return ops
  return ops.flatMap((op): ProgressOp[] => {
    if (op.op === 'lesson') {
      const lessonId = moved(map.lessons, op.lessonId)
      return lessonId === null ? [] : [{ ...op, lessonId, record: renamedRecord(map, op.record) }]
    }
    if (op.op === 'cards') {
      const cards: Record<string, StoredCard> = {}
      for (const [cardId, card] of Object.entries(op.cards)) {
        const id = cardTarget(map, cardId)
        if (id === null) continue
        const have = cards[id]
        cards[id] = have === undefined ? card : laterCard(have, card)
      }
      return Object.keys(cards).length === 0 ? [] : [{ ...op, cards }]
    }
    if (op.op === 'mistakes') {
      const entries = renamedMistakes(map, op.entries)
      return Object.keys(entries).length === 0 ? [] : [{ ...op, entries }]
    }
    if (op.op === 'notes') return [{ ...op, notes: { ...renamedNotes(op.notes, (id) => itemTarget(map, id)) } }]
    return [op]
  })
}
