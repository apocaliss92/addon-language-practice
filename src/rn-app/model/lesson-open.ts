import type { Exercise } from '../../shared/content-schema.js'
import type { LessonRecord } from '../../shared/progress.js'
import type { DeviceCapabilities } from '../capabilities.js'
import { askableIds } from './lesson-ids.js'
import { heldSkips, isOver, openSession, type Step } from './session.js'
import { isShown } from './shown.js'

export interface OpenLesson {
  readonly step: Step
  /** Nothing is left to ask: the player finishes at once. */
  readonly over: boolean
}

/** What the player does when it mounts: the stored run says what is done and which skip still holds; the device says what is shown. */
export function openLesson(exercises: readonly Exercise[], record: LessonRecord | undefined, caps: DeviceCapabilities, maxAsks: number): OpenLesson {
  const counted = askableIds(record, exercises, caps)
  const outcomes = record?.outcomes ?? {}
  const step = openSession(exercises, {
    doneIds: exercises.map((e) => e.id).filter((id) => outcomes[id] !== undefined),
    maxAsks,
    shown: (e) => isShown(e, caps) && counted.includes(e.id),
    held: heldSkips(outcomes, exercises),
  })
  return { step, over: isOver(step.session) }
}
