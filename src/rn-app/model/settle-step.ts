import { isOver, type Session, type Settled, type Step } from './session.js'

/**
 * An answer was checked: what it settled, and a wrong first attempt that will be asked again, are stored now, before
 * the learner can leave. A store that fails does not stop the others, and the failure is raised afterwards, not swallowed.
 */
export function storeStep(step: Step, stored: (settled: Settled) => void): void {
  let failure: { readonly error: unknown } | null = null
  for (const one of [...step.settled, ...step.waiting]) {
    try {
      stored(one)
    } catch (error) {
      failure = failure ?? { error }
    }
  }
  if (failure !== null) throw failure.error
}

export interface AdvanceHandlers {
  /** Put the session after the step on screen. */
  readonly advance: (session: Session) => void
  /** Nothing is left to ask. */
  readonly finish: (session: Session) => void
}

/** Continue: the session moves on, and a lesson with nothing left ends. */
export function advanceStep(step: Step, handlers: AdvanceHandlers): void {
  handlers.advance(step.session)
  if (isOver(step.session)) handlers.finish(step.session)
}

/** A function that acts on its first call only: a double tap on Continue advances once. */
export function once<A>(act: (arg: A) => void): (arg: A) => void {
  let called = false
  return (arg) => {
    if (called) return
    called = true
    act(arg)
  }
}

/**
 * Continue as the stage wires it: the first press runs the handler that is current at that moment (the screen re-renders
 * with new handlers), and any later press does nothing.
 */
export function continueOnce<A>(current: () => (arg: A) => void): (arg: A) => void {
  return once((arg: A) => current()(arg))
}
