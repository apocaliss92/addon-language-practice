import type { VoiceStatus } from './status.js'

/** Which sentence describes what the phone can do: the key of `voice.summary.*`, `voice.head.*` and `voice.body.*`. */
export type VoiceSummary = 'checking' | 'ready' | 'no-voice' | 'no-speech' | 'denied' | 'not-ready' | 'no-listen'

/**
 * One state out of the two answers. A phone that has not answered is `checking`, never absent. The missing voice
 * comes before the others: it is the one the learner fixes on the phone.
 */
export function voiceSummaryOf(status: VoiceStatus): VoiceSummary {
  if (status.speak === 'unknown' || status.listen === 'unknown') return 'checking'
  if (status.speak === 'no-voice') return 'no-voice'
  if (status.speak === 'unsupported') return 'no-speech'
  if (status.listen === 'denied') return 'denied'
  if (status.listen === 'not-ready') return 'not-ready'
  if (status.listen !== 'ready') return 'no-listen'
  return 'ready'
}
