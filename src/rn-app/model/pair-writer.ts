import type { SyncState } from '../../shared/sync.js'
import { cleanOrphans, migrateLegacy, persistPair, rawKeyOf, type KeyValues, type LoadedPair } from './phone-store.js'

export interface PairWriterLog {
  warn(message: string, fields: Record<string, string>): void
}

/**
 * Everything that writes a pair's keys on the phone, one task after another: the one-time move or raw
 * copy (`setUp`), the saves of every change (`save`), and anything else queued with `run`. A save never
 * starts before the set-up before it has finished, so no update can write over a half-moved pair.
 */
export class PairWriter {
  private chain: Promise<unknown> = Promise.resolve()
  private known: SyncState | null = null

  constructor(
    private readonly store: () => KeyValues,
    private readonly log: PairWriterLog,
    /** Called after each save with whether it landed and the keys it could not write. */
    private readonly onSaved: (landed: boolean, failed: readonly string[], next: SyncState) => void,
    /** Called when a queued task throws: the pair is then not known to be saved. The chain goes on either way. */
    private readonly onTaskFailed: (message: string) => void = () => undefined,
  ) {}

  /** What the phone holds as far as it is known; null before the first read and after a failed move. */
  get saved(): SyncState | null {
    return this.known
  }

  forget(): void {
    this.known = null
  }

  /**
   * Queues a task after everything before it. Never a call to the hub: others wait on this queue (`idle`). The caller sees the task's own rejection; the chain itself
   * goes on, so one failed write never stops the ones behind it. A failure is logged and reported through
   * `onTaskFailed`, never swallowed.
   */
  run<T>(task: () => Promise<T>): Promise<T> {
    const mine = this.chain.then(task)
    this.chain = mine.catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error)
      this.log.warn('a write on the phone failed; the writes behind it still run', { error: message })
      this.onTaskFailed(message)
    })
    return mine
  }

  /** Resolves when everything queued so far has run. */
  idle(): Promise<unknown> {
    return this.chain
  }

  setUp(pair: string, loaded: LoadedPair): Promise<unknown> {
    this.chain = this.chain
      .then(async () => {
        if (loaded.migrate) {
          // Every new key is written, the raw copy included, before one old key goes; a failure keeps them all.
          const moved = await migrateLegacy(this.store(), pair, loaded, (message) => this.log.warn(message, {}))
          this.known = moved ? loaded.state : null
          return
        }
        this.known = loaded.state
        await cleanOrphans(this.store(), pair, loaded)
        if (loaded.keepRaw === null) return
        // Anything this build could not read whole is kept as it was, and awaited like any other write.
        const raw = loaded.keepRaw
        await this.store().setItem(rawKeyOf(pair, raw), raw)
        this.log.warn("the progress on the phone was not in this build's shape; the raw copy is kept", {})
      })
      .catch((error: unknown) => this.log.warn('could not set up the progress on the phone', { error: error instanceof Error ? error.message : String(error) }))
    return this.chain
  }

  save(next: SyncState): void {
    this.run(async () => {
      let failed: readonly string[]
      try {
        failed = (await persistPair(this.store(), this.known, next)).failed
      } catch (error: unknown) {
        failed = [error instanceof Error ? error.message : String(error)]
      }
      const landed = failed.length === 0
      // On a failure the known state stays where it was, so the next save writes this change's shards again.
      if (landed) this.known = next
      this.onSaved(landed, failed, next)
    }).catch(() => undefined)
  }
}
