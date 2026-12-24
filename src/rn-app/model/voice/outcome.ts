import type { RecognizeResult } from '@dominevo/viewer-kit'
import { isNotReady } from './not-ready.js'
import { compareSpoken, type Compared, type Spelling } from './spoken.js'

/** Why a try is offered again: nothing here is the learner's answer, so nothing here is a mistake. */
export type AgainReason = 'nothing-heard' | 'busy' | 'cancelled' | 'error'

/** What the screen does with one recognition. */
export type ListenOutcome =
  | ({ readonly kind: 'compared' } & Compared)
  | { readonly kind: 'again'; readonly reason: AgainReason }
  /** The microphone is not allowed: the settings are the way on. */
  | { readonly kind: 'permission' }
  /** The phone knows the language and is not set up to listen to it now: the learner can turn it on and try again. */
  | { readonly kind: 'not-ready' }
  /** The phone cannot recognise this language. */
  | { readonly kind: 'unavailable' }

/** One recognition against the phrase asked. A try that did not hear the learner is never a wrong answer. */
export function listenOutcomeOf(result: RecognizeResult, phrase: string, spelling: Spelling): ListenOutcome {
  switch (result.status) {
    case 'heard':
      return { kind: 'compared', ...compareSpoken(phrase, [result.transcript, ...result.alternatives], spelling) }
    case 'nothing-heard':
    case 'busy':
    case 'cancelled':
    case 'error':
      return { kind: 'again', reason: result.status }
    case 'permission-denied':
    case 'permission-needed':
      return { kind: 'permission' }
    case 'language-missing':
    case 'not-supported':
      return { kind: isNotReady(result) ? 'not-ready' : 'unavailable' }
    case 'available':
      return { kind: 'again', reason: 'error' }
  }
}
