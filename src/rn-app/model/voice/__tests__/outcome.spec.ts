import { describe, expect, it } from 'vitest'
import { profileOf } from '../../../../shared/languages/index.js'
import { listenOutcomeOf } from '../outcome.js'

const de = profileOf('de').fold

describe('what a recognition says', () => {
  it('compares what was heard, the transcript and its alternatives', () => {
    const out = listenOutcomeOf({ status: 'heard', transcript: 'Guten Morgen', alternatives: ['Guten Tag'] }, 'Guten Tag', de)
    expect(out).toMatchObject({ kind: 'compared', complete: true })
  })

  it('never turns nothing-heard, busy, cancelled or error into an answer', () => {
    for (const status of ['nothing-heard', 'busy', 'cancelled', 'error'] as const) expect(listenOutcomeOf({ status }, 'Guten Tag', de)).toEqual({ kind: 'again', reason: status })
  })

  it('sends a refused permission to the settings, and a missing language to its own message', () => {
    expect(listenOutcomeOf({ status: 'permission-denied' }, 'x', de)).toEqual({ kind: 'permission' })
    expect(listenOutcomeOf({ status: 'permission-needed' }, 'x', de)).toEqual({ kind: 'permission' })
    expect(listenOutcomeOf({ status: 'language-missing' }, 'x', de)).toEqual({ kind: 'unavailable' })
    expect(listenOutcomeOf({ status: 'not-supported' }, 'x', de)).toEqual({ kind: 'unavailable' })
  })

  it('reads an availability the host should not have answered with as an error to retry', () => {
    expect(listenOutcomeOf({ status: 'available' }, 'x', de)).toEqual({ kind: 'again', reason: 'error' })
  })
})
