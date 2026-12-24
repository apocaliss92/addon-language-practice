import { UNKNOWN_VOICE } from '../../model/voice/status.js'
import { createPlayback } from '../../model/voice/playback.js'

export type SpeechEnd = 'done' | 'stopped' | 'busy' | 'error'
export interface Said {
  readonly text: string
  readonly slow: boolean
}

export interface VoiceDouble {
  speaks: boolean
  readonly said: Said[]
  stops: number
  /** Ends the sentence being read, as the phone would. */
  end: (how: SpeechEnd) => void
}

const playback = createPlayback()
export const voice: VoiceDouble = { speaks: true, said: [], stops: 0, end: () => undefined }

export function resetVoice(): void {
  playback.clear()
  voice.speaks = true
  voice.said.length = 0
  voice.stops = 0
  voice.end = () => undefined
}

interface Request {
  readonly slow?: boolean
  readonly key?: string
}

/** A play replaces the one before it, which hears `stopped`. */
const speak = (text: string, { slow = false, key }: Request): Promise<SpeechEnd> => {
  voice.end('stopped')
  playback.start(key ?? null)
  voice.said.push({ text, slow })
  return new Promise((resolve) => {
    voice.end = resolve
  })
}
const stopSpeaking = (): void => {
  voice.stops += 1
  playback.clear()
  voice.end('stopped')
}

/** What `useVoice` answers in a spec. */
export const voiceOfSpec = (): unknown => ({ caps: { speak: voice.speaks }, status: UNKNOWN_VOICE, settled: true, speak, stopSpeaking, playback })
