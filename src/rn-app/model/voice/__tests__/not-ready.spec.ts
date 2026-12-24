import { describe, expect, it, vi } from 'vitest'
import * as make from '../../__tests__/make.js'
import { profileOf } from '../../../../shared/languages/index.js'
import { openLesson } from '../../lesson-open.js'
import { currentExercise } from '../../session.js'
import { activityStates, usableActivities } from '../../today/activities.js'
import { askAvailability, createVoiceEngine, NO_INPUT, NO_OUTPUT, type VoiceLog } from '../engine.js'
import { isNotReady, listenStateNow } from '../not-ready.js'
import { listenOutcomeOf } from '../outcome.js'
import { createPlayback } from '../playback.js'
import { capabilitiesOf, UNKNOWN_VOICE, type VoiceStatus } from '../status.js'
import { voiceSummaryOf } from '../summary.js'

const notReady: VoiceStatus = { speak: 'ready', listen: 'not-ready' }

describe('a phone that supports the language and cannot listen now', () => {
  it('is read from the reason, on either status, and from nothing else', () => {
    expect(isNotReady({ status: 'not-supported', reason: 'not-ready' })).toBe(true)
    expect(isNotReady({ status: 'language-missing' })).toBe(false)
    expect(isNotReady({ status: 'language-missing', reason: 'other' })).toBe(false)
    expect(isNotReady(null)).toBe(false)
  })

  it('asks for the detail only when the phone says it cannot, so permission-needed comes first', async () => {
    const detail = vi.fn(async () => ({ status: 'not-supported', reason: 'not-ready' }))
    const phone = (availability: 'permission-needed' | 'available' | 'not-supported') => ({ availability: async () => availability, availabilityDetail: detail })
    expect(await listenStateNow(phone('permission-needed'), 'de-DE')).toBe('ready')
    expect(await listenStateNow(phone('available'), 'de-DE')).toBe('ready')
    expect(detail).not.toHaveBeenCalled()
    expect(await listenStateNow(phone('not-supported'), 'de-DE')).toBe('not-ready')
    expect(detail).toHaveBeenCalledWith('de-DE')
  })

  it('on an older viewer, or when the detail fails, says what it always said', async () => {
    expect(await listenStateNow({ availability: async () => 'language-missing' }, 'de-DE')).toBe('no-language')
    const failing = { availability: async (): Promise<'not-supported'> => 'not-supported', availabilityDetail: () => Promise.reject(new Error('boom')) }
    expect(await listenStateNow(failing, 'de-DE')).toBe('unsupported')
  })

  it('is published by the question the app asks when it opens or comes back', async () => {
    const published: VoiceStatus[] = []
    const input = { availability: async (): Promise<'language-missing'> => 'language-missing', availabilityDetail: async () => ({ status: 'language-missing', reason: 'not-ready' }) }
    askAvailability({ tag: 'de-DE', output: { availability: async () => 'available' }, input, previous: UNKNOWN_VOICE, publish: (s) => published.push(s), warn: () => undefined })
    await vi.waitFor(() => expect(published).toEqual([notReady]))
  })

  it('keeps speaking in a lesson that opens now, in the review and among the activities', () => {
    const speaking = make.pronunciation('p', 'Guten Tag', 'Buongiorno')
    const opened = openLesson([speaking], undefined, capabilitiesOf(notReady), 2)
    expect(opened.over).toBe(false)
    expect(currentExercise(opened.step.session)?.id).toBe('p')
    expect(usableActivities(['speaking'], notReady)).toEqual(['speaking'])
    expect(activityStates(notReady).find((s) => s.id === 'speaking')?.reason).toBeNull()
    expect(voiceSummaryOf(notReady)).toBe('not-ready')
  })

  it('is an outcome of its own: neither an answer nor "this phone does not recognise it"', () => {
    const result = { status: 'language-missing', reason: 'not-ready' } as const
    expect(listenOutcomeOf(result, 'x', profileOf('de'))).toEqual({ kind: 'not-ready' })
  })
})

describe('the log of a recognition', () => {
  const listen = async (recognize: () => Promise<Awaited<ReturnType<typeof NO_INPUT.recognizeOnce>>>): Promise<readonly VoiceLog[]> => {
    const logs: VoiceLog[] = []
    const engine = createVoiceEngine({ host: () => ({ output: NO_OUTPUT, input: { ...NO_INPUT, recognizeOnce: recognize } }), tag: () => 'de-DE', onRecheck: () => undefined, voiceId: () => null, playback: createPlayback(), log: (event) => logs.push(event) })
    await engine.listen(['Guten Tag'])
    return logs
  }

  it('has one line for each try that gave no transcript, with the status and the reason', async () => {
    for (const status of ['nothing-heard', 'cancelled', 'busy', 'error', 'permission-denied', 'not-supported'] as const) expect(await listen(async () => ({ status }))).toEqual([{ kind: 'listen', status, reason: null }])
    expect(await listen(() => Promise.reject(new Error('Guten Tag')))).toEqual([{ kind: 'listen', status: 'error', reason: 'failed-call' }])
  })

  it('has none for a try that was heard', async () => {
    expect(await listen(async () => ({ status: 'heard', transcript: 'Guten Tag', alternatives: [] }))).toEqual([])
  })
})
