/**
 * What the phone keeps of the course so it opens with no network: the catalog, the level indexes and
 * the idiom decks (small, kept whenever they are read) and the unit files the learner opened or downloaded.
 * Files are named by the hash the catalog lists, so a changed file is a new name and an old one is never
 * read as the new. Every write is best effort: a full or missing store leaves the app working online.
 */
import type { FileStore } from './file-store.js'

export type CacheKind = 'index' | 'unit' | 'idioms'

const nameOf = (kind: CacheKind, hash: string): string => `${kind}-${hash}.json`
const CATALOG = 'catalog.json'

export class ContentCache {
  constructor(private readonly store: FileStore) {}

  async readCatalog(): Promise<string | null> {
    return this.safeRead(CATALOG)
  }

  async writeCatalog(text: string): Promise<boolean> {
    return this.safeWrite(CATALOG, text)
  }

  async read(kind: CacheKind, hash: string): Promise<string | null> {
    return this.safeRead(nameOf(kind, hash))
  }

  /** True when the file is now on the phone; false when it could not be written (no space, no store). */
  async write(kind: CacheKind, hash: string, text: string): Promise<boolean> {
    return this.safeWrite(nameOf(kind, hash), text)
  }

  async remove(kind: CacheKind, hash: string): Promise<void> {
    try {
      await this.store.remove(nameOf(kind, hash))
    } catch {
      // A file that cannot be removed stays; the list below still tells the truth.
    }
  }

  /** Which of these unit hashes are on the phone. */
  async keptUnits(hashes: readonly string[]): Promise<ReadonlySet<string>> {
    const kept = await Promise.all(hashes.map(async (hash) => ((await this.safeHas(nameOf('unit', hash))) ? hash : null)))
    return new Set(kept.filter((hash): hash is string => hash !== null))
  }

  private async safeRead(name: string): Promise<string | null> {
    try {
      return await this.store.read(name)
    } catch {
      return null
    }
  }

  private async safeHas(name: string): Promise<boolean> {
    try {
      return await this.store.has(name)
    } catch {
      return false
    }
  }

  private async safeWrite(name: string, text: string): Promise<boolean> {
    try {
      await this.store.write(name, text)
      return true
    } catch {
      return false
    }
  }
}
