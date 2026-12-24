import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { logger, useSpeechInput, useSpeechOutput, type KitSpeechInput, type KitSpeechOutput, type RecognizeResult, type SpeakStatus } from '@dominevo/viewer-kit'
import { askAvailability, createVoiceEngine, hookOrStandIn, NO_INPUT, NO_OUTPUT, type SpeakRequest, type VoiceLog } from './model/voice/engine.js'
import { createPlayback, type Playback } from './model/voice/playback.js'
import { useVoiceList, type VoiceList } from './voice/use-voice-list.js'
import { splitPair } from '../shared/content-schema.js'
import { profileOf } from '../shared/languages/index.js'
import type { DeviceCapabilities } from './capabilities.js'
import { capabilitiesOf, isVoiceSettled, UNKNOWN_VOICE, type VoiceStatus } from './model/voice/status.js'
import { usePractice } from './practice.js'

const NAMESPACE = 'language-practice'

/** What the rest of the app uses of the phone's voice and ears, for the language of the course. */
export interface Voice {
  /** What the phone said it can do. Not-known until it answered. */
  readonly status: VoiceStatus
  /** The phone has answered (or the wait ran out): a screen that depends on it may be drawn. */
  readonly settled: boolean
  /** The yes/no the exercise models read, from `status`. */
  readonly caps: DeviceCapabilities
  /** The tag of the language of the course, or null with no course. */
  readonly tag: string | null
  /** Ask the phone again (after the learner installed a voice). */
  readonly recheck: () => void
  /** Read a text aloud with the voice of the app; one text at a time, a new one ends the one before. */
  readonly speak: (text: string, request: SpeakRequest) => Promise<SpeakStatus>
  readonly stopSpeaking: () => void
  /** What is playing: a play button reads whether it is its own. */
  readonly playback: Playback
  /** The phone's voices for the language, and the one chosen on this phone. */
  readonly voices: VoiceList
  /** Listen once; `hints` is the sentence the learner is expected to say, never a forced match. */
  readonly listen: (hints: readonly string[]) => Promise<RecognizeResult>
  readonly cancelListening: () => void
  readonly openPermissionSettings: () => Promise<void>
}

export const VoiceContext = createContext<Voice | null>(null)

export function useVoice(): Voice {
  const voice = useContext(VoiceContext)
  if (voice === null) throw new Error('useVoice is used outside the VoiceProvider')
  return voice
}

const useNoOutput = (): KitSpeechOutput => NO_OUTPUT
const useNoInput = (): KitSpeechInput => NO_INPUT

// Whether the host has the hooks cannot change while the app runs: the choice is made once, here, so a hook is never called conditionally.
const useOutput: () => KitSpeechOutput = hookOrStandIn(useSpeechOutput, useNoOutput)
const useInput: () => KitSpeechInput = hookOrStandIn(useSpeechInput, useNoInput)

/** A play, a fallback and a try that gave no transcript in the log: the place, the voice, the status, the reason and the length of the text. The text, and what was said, are never logged. */
function logVoice(event: VoiceLog): void {
  if (event.kind === 'fallback') logger.warn(NAMESPACE, 'voice fallback', { place: event.place, reason: event.reason, voiceId: event.voiceId })
  else if (event.kind === 'sample-failed') logger.warn(NAMESPACE, 'voice sample failed', { place: event.place, voiceId: event.voiceId, status: event.status })
  else if (event.kind === 'listen') logger.info(NAMESPACE, 'listen', { status: event.status, reason: event.reason })
  else logger.info(NAMESPACE, 'play', { place: event.place, voiceId: event.voiceId, status: event.status, length: event.length, slow: event.slow })
}

interface Asked {
  readonly tag: string | null
  readonly status: VoiceStatus
}

/** The provider for a language tag. The status it gives is the answer for THAT tag: another language starts not-known again. */
export function VoiceProvider({ tag, children }: { readonly tag: string | null; readonly children: ReactNode }): React.JSX.Element {
  const output = useOutput()
  const input = useInput()
  const [asked, setAsked] = useState<Asked>({ tag: null, status: UNKNOWN_VOICE })
  const [again, setAgain] = useState(0)
  const status = asked.tag === tag ? asked.status : UNKNOWN_VOICE
  const { revision: outputRevision, availability: outputAvailability } = output
  const { revision: inputRevision } = input

  // The first answer, and every time the screen comes back (the host's revision) or the learner asks again.
  useEffect(() => {
    if (tag === null) return undefined
    return askAvailability({
      tag,
      output: { availability: outputAvailability },
      input,
      previous: status,
      publish: (answer) => setAsked({ tag, status: answer }),
      warn: (reason) => logger.warn(NAMESPACE, 'the phone could not say what its voice can do', { reason }),
    })
    // The availability functions are the host's and change identity with its renders: the revision is what says to ask again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tag, outputRevision, inputRevision, again])

  const recheck = useCallback(() => setAgain((n) => n + 1), [])
  // The voices are read again whenever the phone is asked again: a voice installed in the settings shows up on the way back.
  const voices = useVoiceList(tag, output.voices, `${outputRevision}:${again}`)
  const latestVoice = useRef(voices.resolved.voiceId)
  latestVoice.current = voices.resolved.voiceId
  const playback = useMemo(() => createPlayback(), [])
  // The host's hook objects and the tag change with renders: a call reads the latest at the moment it is made.
  const host = useRef({ output, input })
  host.current = { output, input }
  const latestTag = useRef(tag)
  latestTag.current = tag
  const latestRecheck = useRef(recheck)
  const engine = useMemo(
    () => createVoiceEngine({ host: () => host.current, tag: () => latestTag.current, onRecheck: () => latestRecheck.current(), voiceId: () => latestVoice.current, playback, log: logVoice }),
    [playback],
  )
  // The provider going away stops the voice and the microphone, and the calls after it do nothing.
  useEffect(() => {
    engine.attach()
    return engine.dispose
  }, [engine])

  const value = useMemo<Voice>(
    () => ({
      status,
      settled: isVoiceSettled(tag, status),
      caps: capabilitiesOf(status),
      tag,
      recheck,
      speak: engine.speak,
      stopSpeaking: engine.stopSpeaking,
      playback,
      voices,
      listen: engine.listen,
      cancelListening: engine.cancelListening,
      openPermissionSettings: engine.openPermissionSettings,
    }),
    [status, tag, recheck, engine, playback, voices],
  )
  return <VoiceContext.Provider value={value}>{children}</VoiceContext.Provider>
}

/** The voice of the active course: its learned language's tag from the language profile. */
export function CourseVoice({ children }: { readonly children: ReactNode }): React.JSX.Element {
  const { pair } = usePractice()
  const to = pair === null ? null : splitPair(pair)?.to
  return <VoiceProvider tag={to === undefined || to === null ? null : profileOf(to).speechTag}>{children}</VoiceProvider>
}
