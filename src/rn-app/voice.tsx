import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { logger, useSpeechInput, useSpeechOutput, type KitSpeechInput, type KitSpeechOutput, type RecognizeResult, type SpeakStatus } from '@dominevo/viewer-kit'
import { askAvailability, createVoiceEngine, hookOrStandIn, NO_INPUT, NO_OUTPUT } from './model/voice/engine.js'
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
  readonly speak: (text: string, slow?: boolean) => Promise<SpeakStatus>
  readonly stopSpeaking: () => void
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
  const { revision: inputRevision, availability: inputAvailability } = input

  // The first answer, and every time the screen comes back (the host's revision) or the learner asks again.
  useEffect(() => {
    if (tag === null) return undefined
    return askAvailability({
      tag,
      output: { availability: outputAvailability },
      input: { availability: inputAvailability },
      previous: status,
      publish: (answer) => setAsked({ tag, status: answer }),
      warn: (reason) => logger.warn(NAMESPACE, 'the phone could not say what its voice can do', { reason }),
    })
    // The availability functions are the host's and change identity with its renders: the revision is what says to ask again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tag, outputRevision, inputRevision, again])

  const recheck = useCallback(() => setAgain((n) => n + 1), [])
  // The host's hook objects and the tag change with renders: a call reads the latest at the moment it is made.
  const host = useRef({ output, input })
  host.current = { output, input }
  const latestTag = useRef(tag)
  latestTag.current = tag
  const latestRecheck = useRef(recheck)
  const engine = useMemo(() => createVoiceEngine({ host: () => host.current, tag: () => latestTag.current, onRecheck: () => latestRecheck.current() }), [])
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
      listen: engine.listen,
      cancelListening: engine.cancelListening,
      openPermissionSettings: engine.openPermissionSettings,
    }),
    [status, tag, recheck, engine],
  )
  return <VoiceContext.Provider value={value}>{children}</VoiceContext.Provider>
}

/** The voice of the active course: its learned language's tag from the language profile. */
export function CourseVoice({ children }: { readonly children: ReactNode }): React.JSX.Element {
  const { pair } = usePractice()
  const to = pair === null ? null : splitPair(pair)?.to
  return <VoiceProvider tag={to === undefined || to === null ? null : profileOf(to).speechTag}>{children}</VoiceProvider>
}
