/**
 * The hub's three content requests with the phone's copy behind them. The index and the idiom deck are
 * read from the hub and kept; when the hub cannot be reached the kept copy answers. A unit file on the phone
 * is read from it with no request at all; one that is not there is asked of the hub and is NOT kept by
 * this read (the learner keeps a unit by opening a lesson in it or downloading it).
 */
import { CatalogSchema, ContentUnreadableError, IdiomDeckSchema, LevelIndexSchema, UnitFileSchema, contentOrThrow, readContent, type Catalog, type CatalogLevel, type IdiomDeck, type LevelIndex, type UnitFile } from '../../shared/content-schema.js'
import type { ContentCache } from './content-cache.js'
import type { LevelFetchers } from './level-loader.js'

/** The kept text as a value, or null when it does not read (a half-written or older file is a miss, never a crash). */
function parsed<T>(text: string | null, read: (raw: unknown) => T): T | null {
  if (text === null) return null
  try {
    return read(JSON.parse(text))
  } catch {
    return null
  }
}

export function cachedFetchers(online: LevelFetchers, cache: ContentCache): LevelFetchers {
  /** The hub's answer, kept; or, when the hub did not answer, the kept copy (a damaged or newer file is the hub's answer, not an outage). */
  async function throughCache<T>(kind: 'index' | 'idioms', hash: string, ask: () => Promise<T>, read: (raw: unknown) => T): Promise<T> {
    try {
      const value = await ask()
      await cache.write(kind, hash, JSON.stringify(value))
      return value
    } catch (error) {
      if (error instanceof ContentUnreadableError) throw error
      const kept = parsed(await cache.read(kind, hash), read)
      if (kept === null) throw error
      return kept
    }
  }
  return {
    index: (entry: CatalogLevel): Promise<LevelIndex> => throughCache('index', entry.index.hash, () => online.index(entry), (raw) => contentOrThrow(readContent(LevelIndexSchema, raw))),
    idioms: (entry: CatalogLevel): Promise<IdiomDeck> => {
      if (entry.idioms === null) return online.idioms(entry)
      return throughCache('idioms', entry.idioms.hash, () => online.idioms(entry), (raw) => contentOrThrow(readContent(IdiomDeckSchema, raw)))
    },
    unit: async (entry: CatalogLevel, unitId: string): Promise<UnitFile> => {
      const stamp = entry.units.find((u) => u.id === unitId)
      const kept = stamp === undefined ? null : parsed(await cache.read('unit', stamp.hash), (raw) => contentOrThrow(readContent(UnitFileSchema, raw)))
      return kept ?? online.unit(entry, unitId)
    },
  }
}

/** Every file hash the catalog names, across all its language pairs. */
const hashesOf = (catalog: Catalog): ReadonlySet<string> =>
  new Set(catalog.levels.flatMap((l) => [l.index.hash, ...l.units.map((u) => u.hash), ...(l.idioms === null ? [] : [l.idioms.hash])]))

/** The catalog from the hub, kept; when the hub cannot be reached the kept one answers. A catalog the app cannot read is the hub's answer, not an outage. */
export async function catalogThroughCache(ask: () => Promise<Catalog>, cache: ContentCache | null): Promise<Catalog> {
  try {
    const fresh = await ask()
    if (cache !== null && (await cache.writeCatalog(JSON.stringify(fresh)))) await cache.prune(hashesOf(fresh))
    return fresh
  } catch (error) {
    if (cache === null || error instanceof ContentUnreadableError) throw error
    const kept = parsed(await cache.readCatalog(), (raw) => contentOrThrow(readContent(CatalogSchema, raw)))
    if (kept === null) throw error
    return kept
  }
}
