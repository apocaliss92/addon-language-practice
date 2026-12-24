/**
 * What the phone keeps of the course so it opens with no network: the catalog, the level indexes and
 * the idiom decks and the list of the stories (small, kept whenever they are read), the stories opened and the unit files the learner opened or downloaded.
 * Files are named by the hash the catalog lists, so a changed file is a new name and an old one is never
 * read as the new. Every write is best effort: a full or missing store leaves the app working online.
 */
import { UnitFileSchema, contentOrThrow, readContent } from '../../shared/content-schema.js'
import type { UnitStatus } from './download-queue.js'
import { FileStoreError, type FileStore, type WriteFailure } from './file-store.js'

export type CacheKind = 'index' | 'unit' | 'idioms' | 'stories' | 'story'

/** The kept text as a value, or null when it does not read (a half-written or older file is a miss, never a crash). */
export function parsed<T>(text: string | null, read: (raw: unknown) => T): T | null {
  if (text === null) return null
  try {
    return read(JSON.parse(text))
  } catch {
    return null
  }
}

const nameOf = (kind: CacheKind, hash: string): string => `${kind}-${hash}.json`
const CATALOG = 'catalog.json'

export class ContentCache {
  constructor(private readonly store: FileStore) {}

  async readCatalog(): Promise<string | null> {
    return this.safeRead(CATALOG)
  }

  /** True when the catalog is now on the phone. */
  async writeCatalog(text: string): Promise<boolean> {
    return (await this.safeWrite(CATALOG, text)) === null
  }

  async read(kind: CacheKind, hash: string): Promise<string | null> {
    return this.safeRead(nameOf(kind, hash))
  }

  /** null when the file is now on the phone; otherwise why it is not. */
  async write(kind: CacheKind, hash: string, text: string): Promise<WriteFailure | null> {
    return this.safeWrite(nameOf(kind, hash), text)
  }

  async remove(kind: CacheKind, hash: string): Promise<void> {
    try {
      await this.store.remove(nameOf(kind, hash))
    } catch {
      // A file that cannot be removed stays; the list below still tells the truth.
    }
  }

  /** What the phone holds of each unit: a file that reads is `kept`; one that is missing or does not parse is `absent`; one that could not be looked at is `unknown`. */
  async unitStatuses(hashes: readonly string[]): Promise<ReadonlyMap<string, UnitStatus>> {
    const found = await Promise.all(hashes.map(async (hash): Promise<readonly [string, UnitStatus]> => [hash, await this.unitStatus(hash)]))
    return new Map(found)
  }

  /**
   * After a new catalog was read and kept: removes the files it no longer lists, in every language pair. `referenced` is every
   * hash of the whole catalog. A listing that fails removes nothing.
   */
  async prune(referenced: ReadonlySet<string>): Promise<void> {
    let names: readonly string[]
    try {
      names = await this.store.list()
    } catch {
      return
    }
    for (const name of names) {
      const match = /^(index|unit|idioms|stories|story)-(.+)\.json$/.exec(name)
      const hash = match?.[2]
      if (match === null || hash === undefined || referenced.has(hash)) continue
      try {
        await this.store.remove(name)
      } catch {
        // Left for the next catalog.
      }
    }
  }

  private async unitStatus(hash: string): Promise<UnitStatus> {
    let text: string | null
    try {
      text = await this.store.read(nameOf('unit', hash))
    } catch {
      return 'unknown'
    }
    if (text === null) return 'absent'
    try {
      contentOrThrow(readContent(UnitFileSchema, JSON.parse(text)))
      return 'kept'
    } catch {
      return 'absent'
    }
  }

  private async safeRead(name: string): Promise<string | null> {
    try {
      return await this.store.read(name)
    } catch {
      return null
    }
  }

  private async safeWrite(name: string, text: string): Promise<WriteFailure | null> {
    try {
      await this.store.write(name, text)
      return null
    } catch (error) {
      return error instanceof FileStoreError ? error.reason : 'io-error'
    }
  }
}
