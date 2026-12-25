/**
 * Who writes a pair's keys on the phone. Two providers can be alive at once: the app's, on the chosen pair, and the one
 * of a review of another pair (`PracticeProvider`'s `only`). Each writes its own pair; when a pair passes from one to
 * the other, the new writer reads the phone only after the writes already queued by the one before, which writes no more.
 */
export interface PairKeeper {
  /** Resolves when everything queued so far is written. */
  readonly idle: () => Promise<unknown>
}

export class PairOwners {
  private readonly owners = new Map<string, PairKeeper>()

  /** From now on the pair is `keeper`'s; resolves when what the keeper before had queued is written. */
  async claim(pair: string, keeper: PairKeeper): Promise<void> {
    const before = this.owners.get(pair)
    this.owners.set(pair, keeper)
    if (before !== undefined && before !== keeper) await before.idle()
  }

  owns(pair: string, keeper: PairKeeper): boolean {
    return this.owners.get(pair) === keeper
  }
}

/** One for the app run: the providers come and go, the phone's storage is the same. */
export const pairOwners = new PairOwners()
