import type { Idiom, IdiomDeck, Level } from '../../../shared/content-schema.js'
import { LEVELS } from '../../../shared/content-schema.js'
import { recogniseCard } from '../../../shared/id-maps.js'
import { stripAccents } from '../../../shared/languages/index.js'
import type { Progress } from '../../../shared/progress.js'
import { activityOf } from '../today/activities.js'
import type { PoolExercise } from '../today/pool.js'
import type { Turn } from '../today/run.js'
import type { RowGroup } from './paging.js'
import { idiomStatusOf, strengthOf, type IdiomStatus } from './strength.js'

export interface IdiomRow {
  readonly id: string
  readonly idiom: Idiom
  readonly level: Level
  readonly status: IdiomStatus
}

/** The idioms of the decks with what the learner has done with each (the card is the idiom's own). */
export function idiomRows(idioms: readonly Idiom[], progress: Progress): readonly IdiomRow[] {
  return idioms.map((idiom): IdiomRow => ({ id: idiom.id, idiom, level: idiom.level, status: idiomStatusOf(strengthOf(progress.cards[recogniseCard(idiom.id)])) }))
}

export interface IdiomList {
  readonly groups: readonly RowGroup<IdiomRow>[]
}

const searchable = (row: IdiomRow): string => stripAccents(`${row.idiom.term} ${row.idiom.meaning}`)

/** The rows of a level (or all), whose idiom or meaning holds every word typed, grouped by theme in the order the themes first appear. */
export function filterIdioms(rows: readonly IdiomRow[], level: Level | null, query: string): IdiomList {
  const needles = stripAccents(query).split(' ').filter((n) => n !== '')
  const kept = rows.filter((row) => (level === null || row.level === level) && needles.every((n) => searchable(row).includes(n)))
  const themes = [...new Set(kept.map((r) => r.idiom.theme))]
  return { groups: themes.map((title): RowGroup<IdiomRow> => ({ title, rows: kept.filter((r) => r.idiom.theme === title) })) }
}

/** The levels to choose between: none when the rows are of one level (a single choice is no choice). */
export function idiomLevels(rows: readonly IdiomRow[]): readonly Level[] {
  const present = LEVELS.filter((level) => rows.some((r) => r.level === level))
  return present.length > 1 ? present : []
}

/** The idiom exercises that ask about one idiom: the ones that name it. */
export function practiceFor(pool: readonly PoolExercise[], idiomId: string): readonly PoolExercise[] {
  return pool.filter((p) => activityOf(p.exercise) === 'idioms' && p.exercise.items.includes(idiomId))
}

/** The turns of practising one idiom: its exercises, in the pool's order. */
export const practiceTurns = (entries: readonly PoolExercise[]): readonly Turn[] => entries.map((p): Turn => ({ kind: 'exercise', id: p.exercise.id, group: 'free', again: false }))

/** What one level's deck came to: asked and not back yet, read, not there (the level has none), or could not be read. */
export type DeckResult = 'pending' | 'deck' | 'none' | 'failed'

export interface LevelDeck {
  readonly level: Level
  readonly result: DeckResult
}

export type DeckState = 'loading' | 'failed' | 'partial' | 'ready' | 'empty'

/**
 * What the idiom screen may say. Loading until every level answered. Failed only when nothing could be read and something
 * could not; partial when some levels could not be read; empty when the levels have no deck, which is not a failure.
 */
export function deckStateOf(levels: readonly LevelDeck[]): DeckState {
  if (levels.some((l) => l.result === 'pending')) return 'loading'
  const decks = levels.filter((l) => l.result === 'deck').length
  const failed = levels.filter((l) => l.result === 'failed').length
  if (decks === 0) return failed > 0 ? 'failed' : 'empty'
  return failed > 0 ? 'partial' : 'ready'
}

export type { IdiomDeck }

/** What one level's deck answered: its idioms, none, or that it could not be read. */
export interface DeckAnswer {
  readonly result: DeckResult
  readonly idioms: readonly Idiom[]
}

/** The deck of one level, whatever way the loader fails: a rejected promise and a function that throws before it returns one are the same `failed` answer, with the reason for the log. */
export async function readDeck<E>(load: (entry: E) => Promise<IdiomDeck | null>, entry: E): Promise<{ readonly answer: DeckAnswer; readonly error: string | null }> {
  try {
    const deck = await load(entry)
    return { answer: deck === null ? { result: 'none', idioms: [] } : { result: 'deck', idioms: deck.idioms }, error: null }
  } catch (error: unknown) {
    return { answer: { result: 'failed', idioms: [] }, error: error instanceof Error ? error.message : String(error) }
  }
}

/** The answers that belong to the decks being asked for now: what an earlier pair (or an earlier try) answered is not shown for even one frame. */
export function answersOfScope(stored: { readonly scope: string; readonly byLevel: Readonly<Record<string, DeckAnswer>> }, scope: string): Readonly<Record<string, DeckAnswer>> {
  return stored.scope === scope ? stored.byLevel : {}
}
