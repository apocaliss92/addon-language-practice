/** The time a sitting was actually worked on: the gap between two answers counts, but never more than `LONGEST_GAP_MS`, so a phone left on a table adds a little, not an hour. */
export const LONGEST_GAP_MS = 90_000

export interface ActiveClock {
  readonly lastAt: number
  readonly ms: number
}

export const startClock = (at: number): ActiveClock => ({ lastAt: at, ms: 0 })

export function tick(clock: ActiveClock, at: number): ActiveClock {
  return { lastAt: at, ms: clock.ms + Math.min(Math.max(0, at - clock.lastAt), LONGEST_GAP_MS) }
}

/** Whole minutes, rounded up, and none when nothing was done. */
export const minutesOf = (clock: ActiveClock): number => Math.ceil(clock.ms / 60_000)
