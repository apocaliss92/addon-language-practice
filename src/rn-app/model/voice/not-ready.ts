import type { KitSpeechInput } from '@dominevo/viewer-kit'
import { listenStateOf, type ListenState } from './status.js'

/**
 * A phone that knows the language and cannot listen to it NOW: dictation is off, or the speech files are missing (the
 * phone does not say which). The learner can fix it, so nothing is dropped for it. A newer viewer says it with a
 * `reason` beside the status it always gave, and with `availabilityDetail`; the types of the installed kit know neither,
 * and an older viewer has neither, so both are looked at before they are used.
 */
export function isNotReady(answer: unknown): boolean {
  return typeof answer === 'object' && answer !== null && 'reason' in answer && answer.reason === 'not-ready'
}

interface DetailedInput {
  readonly availabilityDetail: (language: string) => Promise<unknown>
}

function givesDetail(input: object): input is DetailedInput {
  return 'availabilityDetail' in input && typeof input.availabilityDetail === 'function'
}

/** What the phone's ears can do now. The detail is asked only when the phone says it cannot: a permission still to be asked comes first. */
export async function listenStateNow(input: Pick<KitSpeechInput, 'availability'>, tag: string): Promise<ListenState> {
  const state = listenStateOf(await input.availability(tag))
  if ((state !== 'no-language' && state !== 'unsupported') || !givesDetail(input)) return state
  // A detail that fails takes nothing away from the answer already given.
  const detail = await input.availabilityDetail(tag).catch((): null => null)
  return isNotReady(detail) ? 'not-ready' : state
}
