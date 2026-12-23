import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { logger, useSpeechInput, useSpeechOutput, type KitSpeechInput, type KitSpeechOutput, type RecognizeResult, type SpeakStatus } from '@dominevo/viewer-kit'
import { splitPair } from '../shared/content-schema.js'
import { profileOf } from '../shared/languages/index.js'
import type { DeviceCapabilities } from './capabilities.js'
import { capabilitiesOf, isSettled, listenStateOf, speakStateOf, UNKNOWN_VOICE, type VoiceStatus } from './model/voice/status.js'
import { usePractice } from './practice.js'

const NAMESPACE = 'language-practice'

/** The sentence is read at this rate when the learner asks for it slower; 1 is the phone's normal speed. */
export const SLOW_RATE = 0.7

/** How long the app waits for the phone's first answer; after it, what has not answered counts as not supported. */
export const ASK_TIMEOUT_MS = 3000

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

/** What an older viewer, or a binary with no speech packages, gives: every call says it is not supported. */
const NO_OUTPUT: KitSpeechOutput = { revision: 0, availability: async () => 'not-supported', voices: async () => [], speak: async () => 'error', stop: () => undefined }
const NO_INPUT: KitSpeechInput = { revision: 0, availability: async () => 'not-supported', recognizeOnce: async () => ({ status: 'not-supported' }), cancel: () => undefined, openPermissionSettings: async () => undefined }
const useNoOutput = (): KitSpeechOutput => NO_OUTPUT
const useNoInput = (): KitSpeechInput => NO_INPUT

// Whether the host has the hooks cannot change while the app runs: the choice is made once, here, so a hook is never called conditionally.
const useOutput: () => KitSpeechOutput = typeof useSpeechOutput === 'function' ? useSpeechOutput : useNoOutput
const useInput: () => KitSpeechInput = typeof useSpeechInput === 'function' ? useSpeechInput : useNoInput

interface Asked {
  readonly tag: string | null
  readonly status: VoiceStatus
}

const answeredAs = (status: VoiceStatus): VoiceStatus => ({ speak: status.speak === 'unknown' ? 'unsupported' : status.speak, listen: status.listen === 'unknown' ? 'unsupported' : status.listen })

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
    let current = true
    const timer = setTimeout(() => current && setAsked((a) => ({ tag, status: answeredAs(a.tag === tag ? a.status : UNKNOWN_VOICE) })), ASK_TIMEOUT_MS)
    Promise.all([outputAvailability(tag), inputAvailability(tag)]).then(
      ([speak, listen]) => current && setAsked({ tag, status: { speak: speakStateOf(speak), listen: listenStateOf(listen) } }),
      (error: unknown) => {
        logger.warn(NAMESPACE, 'the phone could not say what its voice can do', { reason: error instanceof Error ? error.message : String(error) })
        if (current) setAsked({ tag, status: { speak: 'unsupported', listen: 'unsupported' } })
      },
    )
    return () => {
      current = false
      clearTimeout(timer)
    }
    // The availability functions are the host's and change identity with its renders: the revision is what says to ask again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tag, outputRevision, inputRevision, again])

  const recheck = useCallback(() => setAgain((n) => n + 1), [])
  // The host's hook objects change identity with its renders: a call reads the latest at the moment it is made.
  const host = useRef({ output, input })
  host.current = { output, input }

  const value = useMemo<Voice>(
    () => ({
      status,
      settled: isSettled(status),
      caps: capabilitiesOf(status),
      tag,
      recheck,
      speak: async (text, slow = false) => (tag === null ? 'error' : host.current.output.speak({ text, language: tag, ...(slow ? { rate: SLOW_RATE } : {}) }).catch((): SpeakStatus => 'error')),
      stopSpeaking: () => host.current.output.stop(),
      listen: async (hints) => {
        if (tag === null) return { status: 'error' }
        const result = await host.current.input.recognizeOnce({ language: tag, maxAlternatives: 3, hints }).catch((): RecognizeResult => ({ status: 'error' }))
        // A refusal or a language the phone cannot recognise changes what the phone can do: say it to the rest of the app.
        if (result.status === 'permission-denied' || result.status === 'language-missing' || result.status === 'not-supported') recheck()
        return result
      },
      cancelListening: () => host.current.input.cancel(),
      openPermissionSettings: () => host.current.input.openPermissionSettings().catch(() => undefined),
    }),
    [status, tag, recheck],
  )
  return <VoiceContext.Provider value={value}>{children}</VoiceContext.Provider>
}

/** The voice of the active course: its learned language's tag from the language profile. */
export function CourseVoice({ children }: { readonly children: ReactNode }): React.JSX.Element {
  const { pair } = usePractice()
  const to = pair === null ? null : splitPair(pair)?.to
  return <VoiceProvider tag={to === undefined || to === null ? null : profileOf(to).speechTag}>{children}</VoiceProvider>
}
