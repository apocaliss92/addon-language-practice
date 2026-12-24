import type { OpenLesson } from './lesson-open.js'
import { advanceStep, storeStep } from './settle-step.js'
import type { Session, Settled, SkillGroup, Step } from './session.js'
import { passOver, skipGroup } from './session.js'

/** What the player hands the flow: where an answer is stored, where the session goes on, and what ends the run. */
export interface FlowEnds {
  readonly store: (settled: Settled) => void
  readonly advance: (session: Session) => void
  readonly finish: (session: Session) => void
}

/**
 * An answer that settles at once (a silent run, a skip): it is stored, and the session moves on WHETHER OR NOT the
 * store failed. A failed save never traps the learner on the screen; the failure is raised afterwards, and the
 * "not saved" notice is the progress state's own, so it shows either way.
 */
export function settleAndAdvance(step: Step, ends: FlowEnds): void {
  try {
    storeStep(step, ends.store)
  } finally {
    advanceStep(step, { advance: ends.advance, finish: ends.finish })
  }
}

/** The learner cannot speak, or cannot listen, now: the group is skipped for this session, stored, and the session moves on. */
export function skipAndAdvance(session: Session, group: SkillGroup, ends: FlowEnds): void {
  settleAndAdvance(skipGroup(session, group), ends)
}

/** "Next" in a lesson already done: on to the next exercise, or to the end, with nothing stored. */
export function passAndAdvance(session: Session, ends: Pick<FlowEnds, 'advance' | 'finish'>): void {
  advanceStep({ session: passOver(session), settled: [], waiting: [] }, ends)
}

/** What runs when the player mounts: the skips that still hold are stored, and a lesson with nothing left to ask ends at once, stored or not. */
export function mountFlow(opened: OpenLesson, ends: Pick<FlowEnds, 'store' | 'finish'>): void {
  try {
    storeStep(opened.step, ends.store)
  } finally {
    if (opened.over) ends.finish(opened.step.session)
  }
}
