import { describe, expect, it } from 'vitest'
import type { VoiceStatus } from '../status.js'
import { voiceSummaryOf } from '../summary.js'

const of = (speak: VoiceStatus['speak'], listen: VoiceStatus['listen']): VoiceStatus => ({ speak, listen })

describe('the one line that says what the phone can do with a voice', () => {
  it('waits for the phone instead of calling it absent', () => {
    expect(voiceSummaryOf(of('unknown', 'unknown'))).toBe('checking')
    expect(voiceSummaryOf(of('ready', 'unknown'))).toBe('checking')
  })
  it('says ready only when it can both speak and listen', () => {
    expect(voiceSummaryOf(of('ready', 'ready'))).toBe('ready')
  })
  it('puts the missing voice first, because it is the one the learner can fix', () => {
    expect(voiceSummaryOf(of('no-voice', 'ready'))).toBe('no-voice')
    expect(voiceSummaryOf(of('no-voice', 'denied'))).toBe('no-voice')
  })
  it('names a refused microphone and a language the phone does not recognise', () => {
    expect(voiceSummaryOf(of('ready', 'denied'))).toBe('denied')
    expect(voiceSummaryOf(of('ready', 'no-language'))).toBe('no-listen')
    expect(voiceSummaryOf(of('ready', 'unsupported'))).toBe('no-listen')
  })
  it('says there is nothing when the phone has no speech at all', () => {
    expect(voiceSummaryOf(of('unsupported', 'unsupported'))).toBe('no-speech')
    expect(voiceSummaryOf(of('unsupported', 'ready'))).toBe('no-speech')
  })
})
