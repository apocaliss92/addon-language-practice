/**
 * Reading content from the hub, online. A level is its index plus its unit files; each file is fetched by
 * the name and hash the catalog lists, and kept in memory under that hash for the life of the app, so
 * opening a level again asks for nothing and a changed file (a new hash) is fetched anew. Nothing here is
 * written to device storage: unit and idiom files are never key-value values.
 */
import { levelIdOf, type CatalogLevel, type IdiomDeck, type LevelContent, type LevelIndex, type UnitFile } from '../../shared/content-schema.js'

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
}

/**
 * A level from its index and its unit files. One unit file that cannot be read leaves only that unit out
 * (named in `missing`); the index failing fails the level, because nothing can be listed without it.
 */
export async function loadLevelTolerant(entry: CatalogLevel, fetch: LevelFetchers, indexes: HashCache<LevelIndex>, units: HashCache<UnitFile>): Promise<LoadedLevel> {
  const index = await indexes.through(entry.index.hash, () => fetch.index(entry))
  const files: UnitFile[] = []
  const missing: string[] = []
  for (const unit of entry.units) {
    try {
      files.push(await units.through(unit.hash, () => fetch.unit(entry, unit.id)))
    } catch {
      missing.push(unit.id)
    }
  }
  const content: LevelContent = { id: levelIdOf(entry.pair, entry.level), from: entry.from, to: entry.to, level: entry.level, title: index.title, version: index.version, units: files }
  return { content, missing }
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

/** The idiom deck of a level, or null when the level has none (no request is made then). */
export async function loadIdioms(entry: CatalogLevel, fetch: LevelFetchers, decks: HashCache<IdiomDeck>): Promise<IdiomDeck | null> {
  if (entry.idioms === null) return null
  return decks.through(entry.idioms.hash, () => fetch.idioms(entry))
}

export type ContentProgress = {
  readonly catalog: 'pending' | 'answered' | 'failed'
  readonly levels: 'pending' | 'loaded' | 'none' | 'failed'
}
export type ContentState = 'loading' | 'unreachable' | 'empty' | 'ready'

/** What the screens say: still asking, the hub cannot be reached, the hub answered with nothing, or there is content. Never one in place of another. */
export function contentStateOf(progress: ContentProgress): ContentState {
  if (progress.catalog === 'failed' || progress.levels === 'failed') return 'unreachable'
  if (progress.catalog === 'pending' || progress.levels === 'pending') return 'loading'
  return progress.levels === 'none' ? 'empty' : 'ready'
}
