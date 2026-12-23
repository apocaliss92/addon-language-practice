/** One try at listening, tied to the exercise that started it. */
export interface Ticket {
  readonly serial: number
  readonly exerciseId: string
}

export interface ListenGuard {
  /** The exercise on screen takes over: a try of another exercise is stale from now on. */
  readonly open: (exerciseId: string) => void
  /** A new try starts; the one before it is stale. */
  readonly begin: () => Ticket
  /** The result of this try may be used (once): nothing newer started, the same exercise is on screen, the screen is still there. */
  readonly take: (ticket: Ticket) => boolean
  /** The exercise left (skip, back, unmount). Returns whether a try was still waiting, so the caller cancels the microphone only then. */
  readonly close: () => boolean
}

/**
 * A speech recognition can outlive its exercise: the learner skips, or goes back, while the phone still listens. Its
 * late result must never answer, settle or advance another exercise.
 */
export function createListenGuard(): ListenGuard {
  let serial = 0
  let exerciseId: string | null = null
  let waiting = false
  return {
    open: (id) => {
      exerciseId = id
      waiting = false
      serial++
    },
    begin: () => {
      serial++
      waiting = true
      return { serial, exerciseId: exerciseId ?? '' }
    },
    take: (ticket) => {
      const mine = exerciseId !== null && ticket.serial === serial && ticket.exerciseId === exerciseId
      if (mine) waiting = false
      return mine
    },
    close: () => {
      const was = waiting
      exerciseId = null
      waiting = false
      serial++
      return was
    },
  }
}
