/** One play: the value `start` returns and `end` takes back, so a play that was replaced cannot end the one after it. */
export type PlayTicket = number

/**
 * What is playing, for the whole app: one thing at a time. A button asks whether its own key is the one playing, and is
 * told when that changes. A play with no button of its own (`null`) still ends the one before it.
 */
export interface Playback {
  readonly current: () => string | null
  readonly subscribe: (listener: () => void) => () => void
  readonly start: (key: string | null) => PlayTicket
  /** The play of `ticket` is still the one running. */
  readonly holds: (ticket: PlayTicket) => boolean
  /** The play of `ticket` is over; nothing happens when another play replaced it. */
  readonly end: (ticket: PlayTicket) => void
  /** Nothing plays any more (the learner stopped it, the screen went away). */
  readonly clear: () => void
}

export function createPlayback(): Playback {
  let key: string | null = null
  let ticket: PlayTicket = 0
  const listeners = new Set<() => void>()
  const set = (next: string | null): void => {
    if (next === key) return
    key = next
    for (const listener of listeners) listener()
  }
  return {
    current: () => key,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    start: (next) => {
      ticket += 1
      set(next)
      return ticket
    },
    holds: (held) => held === ticket,
    end: (ended) => {
      if (ended === ticket) set(null)
    },
    clear: () => {
      ticket += 1
      set(null)
    },
  }
}

/** A button leaving the screen ends what IT was reading, and leaves alone what another button reads. */
export function stopIfCurrent(playback: Playback, key: string, stop: () => void): void {
  if (playback.current() === key) stop()
}
