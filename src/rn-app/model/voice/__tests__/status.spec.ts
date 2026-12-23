import { describe, expect, it } from 'vitest'
import { activityStates, usableActivities } from '../../today/activities.js'
import { capabilitiesOf, isSettled, isVoiceSettled, listenStateOf, speakStateOf, UNKNOWN_VOICE, type VoiceStatus } from '../status.js'

const ready: VoiceStatus = { speak: 'ready', listen: 'ready' }

describe('what the phone said about its voice and ears', () => {
  it('reads the host answers into the states the app works with', () => {
    expect(speakStateOf('available')).toBe('ready')
    expect(speakStateOf('language-missing')).toBe('no-voice')
    expect(speakStateOf('not-supported')).toBe('unsupported')
    expect(listenStateOf('available')).toBe('ready')
    expect(listenStateOf('language-missing')).toBe('no-language')
    expect(listenStateOf('not-supported')).toBe('unsupported')
    expect(listenStateOf('permission-denied')).toBe('denied')
  })

  it('treats a permission not asked yet as ready: it is asked when the learner taps the microphone', () => {
    expect(listenStateOf('permission-needed')).toBe('ready')
  })

  it('is not known until the phone answered, and not-known is not an answer', () => {
    expect(isSettled(UNKNOWN_VOICE)).toBe(false)
    expect(isSettled({ speak: 'ready', listen: 'unknown' })).toBe(false)
    expect(isSettled({ speak: 'unsupported', listen: 'no-language' })).toBe(true)
  })

  it('lets an exercise through only on a state that can do it', () => {
    expect(capabilitiesOf(ready)).toEqual({ speak: true, recognise: true })
    for (const listen of ['unknown', 'no-language', 'unsupported', 'denied'] as const) expect(capabilitiesOf({ speak: 'ready', listen }).recognise).toBe(false)
    for (const speak of ['unknown', 'no-voice', 'unsupported'] as const) expect(capabilitiesOf({ speak, listen: 'ready' }).speak).toBe(false)
  })
})

describe('why an activity cannot run', () => {
  const reasons = (status: VoiceStatus): Record<string, string | null> => Object.fromEntries(activityStates(status).filter((s) => s.id === 'listening' || s.id === 'speaking').map((s) => [s.id, s.reason]))

  it('says "checking", never "not available", while the phone has not answered', () => {
    expect(reasons(UNKNOWN_VOICE)).toEqual({ listening: 'checking', speaking: 'checking' })
  })

  it('names each cause: voice missing, no speech at all, language not recognised, permission refused', () => {
    expect(reasons({ speak: 'no-voice', listen: 'no-language' })).toEqual({ listening: 'voice-missing', speaking: 'not-recognised' })
    expect(reasons({ speak: 'unsupported', listen: 'unsupported' })).toEqual({ listening: 'voice-unsupported', speaking: 'not-recognised' })
    expect(reasons({ speak: 'ready', listen: 'denied' })).toEqual({ listening: null, speaking: 'permission-denied' })
    expect(reasons(ready)).toEqual({ listening: null, speaking: null })
  })

  it('plans listening and speaking only when the phone can do them', () => {
    const on = ['cards', 'listening', 'speaking'] as const
    expect(usableActivities(on, UNKNOWN_VOICE)).toEqual(['cards'])
    expect(usableActivities(on, { speak: 'ready', listen: 'denied' })).toEqual(['cards', 'listening'])
    expect(usableActivities(on, ready)).toEqual(['cards', 'listening', 'speaking'])
  })
})

describe('isVoiceSettled', () => {
  it('with no course there is nothing to wait for: the phone is never asked about a language that is not there', () => {
    expect(isVoiceSettled(null, UNKNOWN_VOICE)).toBe(true)
  })

  it('with a course it waits for the phone, as before', () => {
    expect(isVoiceSettled('de-DE', UNKNOWN_VOICE)).toBe(false)
    expect(isVoiceSettled('de-DE', { speak: 'ready', listen: 'ready' })).toBe(true)
  })
})
