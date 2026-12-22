/**
 * Reading content from the hub, online. A level is its index plus its unit files; each file is fetched by
 * the name and hash the catalog lists, and kept in memory under that hash for the life of the app, so
 * opening a level again asks for nothing and a changed file (a new hash) is fetched anew. Nothing here is
 * written to device storage: unit and idiom files are never key-value values.
 */
import type { GapReason, UnitGap } from './path.js'
import { ContentUnreadableError, levelIdOf, type CatalogLevel, type IdiomDeck, type Level, type LevelContent, type LevelIndex, type UnitFile } from '../../shared/content-schema.js'

/** The three requests, each of which throws on a network failure or a refusal. */
export interface LevelFetchers {
  index(entry: CatalogLevel): Promise<LevelIndex>
  unit(entry: CatalogLevel, unitId: string): Promise<UnitFile>
  idioms(entry: CatalogLevel): Promise<IdiomDeck>
}

/** A value by the hash of the file it came from. */
export class HashCache<T> {
  private readonly values = new Map<string, T>()

  async through(hash: string, read: () => Promise<T>): Promise<T> {
    const known = this.values.get(hash)
    if (known !== undefined) return known
    const value = await read()
    this.values.set(hash, value)
    return value
  }
}

export interface LoadedLevel {
  readonly content: LevelContent
  /** Units whose file could not be read now; the rest of the level is usable and a retry asks for these only. */
  readonly missing: readonly string[]
  /** The same units with their title, place in the list and why they are out: damaged, or not fetched. */
  readonly gaps: readonly UnitGap[]
}

function gapReasonOf(error: unknown): GapReason {
  if (!(error instanceof ContentUnreadableError)) return 'unreachable'
  return error.failure.reason === 'needs-newer-app' ? 'newer-app' : 'damaged'
}

/**
 * A level from its index and its unit files. One unit file that is damaged or cannot be fetched leaves only that unit out
 * (named in `missing`); one written for a newer app is left out the same way, with its own reason; the index failing fails the level, because nothing can be listed without it.
 */
export async function loadLevelTolerant(entry: CatalogLevel, fetch: LevelFetchers, indexes: HashCache<LevelIndex>, units: HashCache<UnitFile>): Promise<LoadedLevel> {
  const index = await indexes.through(entry.index.hash, () => fetch.index(entry))
  const files: UnitFile[] = []
  const missing: string[] = []
  const gaps: UnitGap[] = []
  let damaged: ContentUnreadableError | null = null
  for (const [position, unit] of entry.units.entries()) {
    try {
      files.push(await units.through(unit.hash, () => fetch.unit(entry, unit.id)))
    } catch (error) {
      if (error instanceof ContentUnreadableError) damaged = error
      // One file that is damaged, or written for a newer app, leaves out only its unit, and says which.
      missing.push(unit.id)
      gaps.push({ id: unit.id, title: index.units.find((u) => u.id === unit.id)?.title ?? unit.id, position, reason: gapReasonOf(error) })
    }
  }
  // Nothing readable and at least one file damaged: the level itself is unreadable, not empty.
  if (files.length === 0 && damaged !== null) throw damaged
  const content: LevelContent = { id: levelIdOf(entry.pair, entry.level), from: entry.from, to: entry.to, level: entry.level, title: index.title, version: index.version, units: files }
  return { content, missing, gaps }
}

/** Every unit must be readable (the strict form); a missing one throws. */
export async function loadLevel(entry: CatalogLevel, fetch: LevelFetchers, indexes: HashCache<LevelIndex>, units: HashCache<UnitFile>): Promise<LevelContent> {
  const { content, missing } = await loadLevelTolerant(entry, fetch, indexes, units)
  if (missing.length > 0) throw new Error(`could not read the units ${missing.join(', ')} of ${content.id}`)
  return content
}

/**
 * After a retry the levels already on screen are kept as they are when nothing in them changed, so a screen
 * holding an exercise in progress is not rebuilt around a new but equal object.
 */
export function keepEqualLevels(previous: readonly LevelContent[], next: readonly LevelContent[]): readonly LevelContent[] {
  return next.map((level) => {
    const before = previous.find((p) => p.id === level.id)
    const same = before !== undefined && before.version === level.version && before.units.length === level.units.length && before.units.every((u, i) => u === level.units[i])
    return same ? before : level
  })
}

/** A level the hub listed whose files this app cannot read: named, never just absent from the list. */
export interface UnreadableLevel {
  readonly level: Level
  /** `needs-newer-app`: written for a newer version of the app; `unreadable`: the files are damaged or of a shape this app does not know. */
  readonly reason: 'needs-newer-app' | 'unreadable'
}

export interface LoadedLevels {
  readonly loaded: readonly LoadedLevel[]
  readonly unreadable: readonly UnreadableLevel[]
  /** Levels that failed for any other reason (the hub could not be reached): logged by the caller. */
  readonly failed: readonly string[]
}

/**
 * Every level of the pair, each on its own: a level whose files cannot be read is reported in `unreadable`
 * and the others still load; one that failed any other way is in `failed`.
 */
export async function loadLevelsTolerant(entries: readonly CatalogLevel[], fetch: LevelFetchers, indexes: HashCache<LevelIndex>, units: HashCache<UnitFile>): Promise<LoadedLevels> {
  const settled = await Promise.allSettled(entries.map((entry) => loadLevelTolerant(entry, fetch, indexes, units)))
  const loaded: LoadedLevel[] = []
  const unreadable: UnreadableLevel[] = []
  const failed: string[] = []
  settled.forEach((result, i) => {
    if (result.status === 'fulfilled') loaded.push(result.value)
    else if (result.reason instanceof ContentUnreadableError) unreadable.push({ level: entries[i]?.level ?? 'A1', reason: result.reason.failure.reason })
    else failed.push(result.reason instanceof Error ? result.reason.message : String(result.reason))
  })
  return { loaded, unreadable, failed }
}

/** The idiom deck of a level, or null when the level has none (no request is made then). */
export async function loadIdioms(entry: CatalogLevel, fetch: LevelFetchers, decks: HashCache<IdiomDeck>): Promise<IdiomDeck | null> {
  if (entry.idioms === null) return null
  return decks.through(entry.idioms.hash, () => fetch.idioms(entry))
}

export type ContentProgress = {
  /** `newer-app` / `unreadable`: the hub answered, with a catalog this app cannot read. */
  readonly catalog: 'pending' | 'answered' | 'failed' | 'newer-app' | 'unreadable'
  /** `newer-app` / `unreadable`: every level of the pair is one this app cannot read. */
  readonly levels: 'pending' | 'loaded' | 'none' | 'newer-app' | 'unreadable' | 'failed'
}
export type ContentState = 'loading' | 'unreachable' | 'empty' | 'newer-app' | 'unreadable' | 'ready'

/** How a failed catalog request counts: a catalog this app cannot read (newer schema, damaged) is named so; anything else is the hub being unreachable. */
export function catalogAskOf(error: unknown): ContentProgress['catalog'] {
  if (!(error instanceof ContentUnreadableError)) return 'failed'
  return error.failure.reason === 'needs-newer-app' ? 'newer-app' : 'unreadable'
}

/** What the screens say: still asking, the hub cannot be reached, the hub answered with nothing, there is content, or what is there is written for a newer app (`newer-app`) or damaged (`unreadable`). Never one in place of another. */
export function contentStateOf(progress: ContentProgress): ContentState {
  if (progress.catalog === 'failed' || progress.levels === 'failed') return 'unreachable'
  if (progress.catalog === 'newer-app' || progress.catalog === 'unreadable') return progress.catalog
  if (progress.catalog === 'pending' || progress.levels === 'pending') return 'loading'
  if (progress.levels === 'newer-app' || progress.levels === 'unreadable') return progress.levels
  return progress.levels === 'none' ? 'empty' : 'ready'
}
