import { describe, expect, it } from 'vitest'
import type { SpeechVoice } from '@dominevo/viewer-kit'
import { automaticOf, kindOf, parseChoice, rankVoices, regionOf, resolveVoice, voicesSignature } from '../voices.js'

const voice = (id: string, language = 'de-DE', quality: SpeechVoice['quality'] = 'default'): SpeechVoice => ({ id, name: id.split('.').at(-1) ?? id, language, quality })

const PREMIUM = voice('com.apple.voice.premium.de-DE.Anna', 'de-DE', 'enhanced')
const ENHANCED = voice('com.apple.voice.enhanced.de-DE.Petra', 'de-DE', 'enhanced')
const COMPACT = voice('com.apple.voice.compact.de-DE.Anna')
const ELOQUENCE = voice('com.apple.eloquence.de-DE.Eddy')
const SYNTHESIS = voice('com.apple.speech.synthesis.voice.Fred')
const AUSTRIAN = voice('com.apple.voice.premium.de-AT.Lena', 'de-AT', 'enhanced')

describe('the kind of a voice', () => {
  it('reads the family from the id, which tells premium from enhanced where the quality does not', () => {
    expect(kindOf(PREMIUM)).toBe('premium')
    expect(kindOf(ENHANCED)).toBe('enhanced')
    expect(kindOf(COMPACT)).toBe('standard')
    expect(kindOf(ELOQUENCE)).toBe('synthetic')
    expect(kindOf(SYNTHESIS)).toBe('synthetic')
  })
  it('reads the quality when the id names no family (Android)', () => {
    expect(kindOf(voice('de-de-x-nfh-network', 'de-DE', 'enhanced'))).toBe('enhanced')
    expect(kindOf(voice('de-de-x-nfh-local'))).toBe('standard')
  })
})

describe('the region of a voice', () => {
  it('is the region part of its tag, upper case, or null when the tag has none', () => {
    expect(regionOf('de-AT')).toBe('AT')
    expect(regionOf('de_ch')).toBe('CH')
    expect(regionOf('zh-Hans-CN')).toBe('CN')
    expect(regionOf('de')).toBeNull()
  })
})

describe('the voices, best first', () => {
  it('puts the exact region first, then premium, enhanced, standard and synthetic', () => {
    const rows = rankVoices([SYNTHESIS, COMPACT, AUSTRIAN, ELOQUENCE, ENHANCED, PREMIUM], 'de-DE')
    expect(rows.map((r) => r.voice.id)).toEqual([PREMIUM.id, ENHANCED.id, COMPACT.id, SYNTHESIS.id, ELOQUENCE.id, AUSTRIAN.id])
    expect(rows[0]).toMatchObject({ kind: 'premium', region: 'DE', exact: true, source: 'phone' })
    expect(rows.at(-1)).toMatchObject({ kind: 'premium', region: 'AT', exact: false })
  })
  it('keeps the order of the list for two voices of the same rank', () => {
    const other = voice('com.apple.voice.compact.de-DE.Markus')
    expect(rankVoices([other, COMPACT], 'de-DE').map((r) => r.voice.id)).toEqual([other.id, COMPACT.id])
    expect(rankVoices([COMPACT, other], 'de-DE').map((r) => r.voice.id)).toEqual([COMPACT.id, other.id])
  })
  it('drops a second entry with the same id', () => {
    expect(rankVoices([COMPACT, COMPACT], 'de-DE')).toHaveLength(1)
  })
})

describe('the voice the app uses', () => {
  const rows = rankVoices([COMPACT, ENHANCED, AUSTRIAN], 'de-DE')
  it('automatic means the first of the ranking: an enhanced voice of the region beats a premium one of another region', () => {
    expect(automaticOf(rows)?.voice.id).toBe(ENHANCED.id)
    expect(automaticOf([])).toBeNull()
  })
  it('automatic is the default', () => {
    expect(resolveVoice(null, rows, true)).toEqual({ mode: 'automatic', voiceId: ENHANCED.id, fallback: null })
  })
  it('a picked voice that is installed is used', () => {
    expect(resolveVoice(COMPACT.id, rows, true)).toEqual({ mode: 'picked', voiceId: COMPACT.id, fallback: null })
  })
  it('a picked voice that is no longer installed falls back to automatic and says why', () => {
    expect(resolveVoice('com.apple.voice.premium.de-DE.Gone', rows, true)).toEqual({ mode: 'automatic', voiceId: ENHANCED.id, fallback: { reason: 'not-installed', wanted: 'com.apple.voice.premium.de-DE.Gone' } })
  })
  it('before the phone has listed its voices nothing is called missing, and no voice is named', () => {
    expect(resolveVoice(COMPACT.id, [], false)).toEqual({ mode: 'picked', voiceId: null, fallback: null })
    expect(resolveVoice(null, [], false)).toEqual({ mode: 'automatic', voiceId: null, fallback: null })
  })
  it('a phone that lists no voice leaves the choice to the phone', () => {
    expect(resolveVoice(null, [], true)).toEqual({ mode: 'automatic', voiceId: null, fallback: null })
  })
})

describe('the stored choice', () => {
  it('is a voice id, or automatic for nothing stored or an empty value', () => {
    expect(parseChoice('com.apple.voice.compact.de-DE.Anna')).toBe('com.apple.voice.compact.de-DE.Anna')
    expect(parseChoice(null)).toBeNull()
    expect(parseChoice('  ')).toBeNull()
  })
})

describe('the signature of a list', () => {
  it('changes when a voice is added or its kind changes, not with the order', () => {
    const a = voicesSignature(rankVoices([COMPACT, ENHANCED], 'de-DE'))
    expect(voicesSignature(rankVoices([ENHANCED, COMPACT], 'de-DE'))).toBe(a)
    expect(voicesSignature(rankVoices([COMPACT, ENHANCED, PREMIUM], 'de-DE'))).not.toBe(a)
  })
})
