/**
 * Who writes a pair's keys on the phone. Two providers can be alive at once: the app's, on the chosen pair, and the one
 * of a review of another pair (`PracticeProvider`'s `only`). Each writes its own pair. When a pair passes on, the claims
 * wait in ONE line: each for the claim before it and for all that one had queued, so nobody reads the phone while an
 * earlier writer, however far back, has not finished. A keeper that lost the pair writes it no more.
 */
export interface PairKeeper {
  /** Resolves when everything queued so far is written. Only writes on the phone are queued, never a call to the hub. */
  readonly idle: () => Promise<unknown>
}

interface Claim {
  readonly keeper: PairKeeper
  /** Another number for every claim of the pair. */
  readonly turn: number
  /** Resolves when the claims before this one have written everything. */
  readonly ready: Promise<void>
  /** The keeper has the pair on screen. */
  readonly inUse: boolean
}

export class PairOwners {
  private readonly claims = new Map<string, Claim>()

  /** From now on the pair is `keeper`'s; resolves when every keeper before has written what it had queued. */
  claim(pair: string, keeper: PairKeeper): Promise<void> {
    return this.take(pair, keeper, true).ready
  }

  /** Takes a pair nobody has on screen, to put it away: the turn of the claim, or null when somebody has. */
  async claimIfFree(pair: string, keeper: PairKeeper): Promise<number | null> {
    if (this.claims.get(pair)?.inUse === true) return null
    const { turn, ready } = this.take(pair, keeper, false)
    await ready
    return turn
  }

  /** The keeper has the pair on screen no more; it may still write it until somebody else claims it. */
  release(pair: string, keeper: PairKeeper): void {
    const held = this.claims.get(pair)
    if (held?.keeper === keeper) this.claims.set(pair, { ...held, inUse: false })
  }

  owns(pair: string, keeper: PairKeeper): boolean {
    return this.claims.get(pair)?.keeper === keeper
  }

  /** The turn of the last claim: when it changes, somebody took the pair since. */
  turnOf(pair: string): number {
    return this.claims.get(pair)?.turn ?? 0
  }

  private take(pair: string, keeper: PairKeeper, inUse: boolean): Claim {
    const before = this.claims.get(pair)
    const ready = before === undefined ? Promise.resolve() : before.ready.then(() => before.keeper.idle()).then(() => undefined)
    const claim: Claim = { keeper, turn: (before?.turn ?? 0) + 1, ready, inUse }
    this.claims.set(pair, claim)
    return claim
  }
}

/** One for the app run: the providers come and go, the phone's storage is the same. */
export const pairOwners = new PairOwners()
