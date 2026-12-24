import type { KitSpeechInput, KitSpeechOutput, RecognizeResult, SpeakStatus } from '@dominevo/viewer-kit'
import type { Playback } from './playback.js'
import { isNotReady, listenStateNow } from './not-ready.js'
import { speakStateOf, type VoiceStatus } from './status.js'

/** How long the app waits for the phone's first answer; after it, what has not answered counts as not supported. */
export const ASK_TIMEOUT_MS = 3000

/** The sentence is read at this rate when the learner asks for it slower; 1 is the phone's normal speed. */
export const SLOW_RATE = 0.7

/** What an older viewer, or a binary with no speech packages, gives: every call says it is not supported. */
export const NO_OUTPUT: KitSpeechOutput = { revision: 0, availability: async () => 'not-supported', voices: async () => [], speak: async () => 'error', stop: () => undefined }
export const NO_INPUT: KitSpeechInput = { revision: 0, availability: async () => 'not-supported', recognizeOnce: async () => ({ status: 'not-supported' }), cancel: () => undefined, openPermissionSettings: async () => undefined }

/** The host's hook when it has one, else the stand-in that says not-supported. A host cannot change this while the app runs. */
export function hookOrStandIn<T>(hook: T | undefined, standIn: T): T {
  return typeof hook === 'function' ? hook : standIn
}

/** What the phone has not answered yet counts as not supported once the wait ran out. */
export const answeredAs = (status: VoiceStatus): VoiceStatus => ({ speak: status.speak === 'unknown' ? 'unsupported' : status.speak, listen: status.listen === 'unknown' ? 'unsupported' : status.listen })

export interface AskOptions {
  readonly tag: string
  readonly output: Pick<KitSpeechOutput, 'availability'>
  readonly input: Pick<KitSpeechInput, 'availability'>
  /** What was known for this tag before asking (not-known when nothing). */
  readonly previous: VoiceStatus
  readonly timeoutMs?: number
  readonly publish: (status: VoiceStatus) => void
  readonly warn: (reason: string) => void
}

/**
 * Ask the phone what its voice and ears can do for `tag`. When the wait runs out, what has not answered is published as
 * not supported; a later answer still replaces it. The returned function ends the question: an answer that arrives after
 * it (the screen came back, the language changed) publishes nothing.
 */
export function askAvailability({ tag, output, input, previous, timeoutMs = ASK_TIMEOUT_MS, publish, warn }: AskOptions): () => void {
  let current = true
  const timer = setTimeout(() => current && publish(answeredAs(previous)), timeoutMs)
  Promise.all([output.availability(tag), listenStateNow(input, tag)]).then(
    ([speak, listen]) => {
      clearTimeout(timer)
      if (current) publish({ speak: speakStateOf(speak), listen })
    },
    (error: unknown) => {
      clearTimeout(timer)
      warn(error instanceof Error ? error.message : String(error))
      if (current) publish({ speak: 'unsupported', listen: 'unsupported' })
    },
  )
  return () => {
    current = false
    clearTimeout(timer)
  }
}

export interface HostVoice {
  readonly output: KitSpeechOutput
  readonly input: KitSpeechInput
}

/** One request to read a text aloud. */
export interface SpeakRequest {
  /** Where in the app the play was asked (`words.row`, `feedback`): it goes to the log, the text never does. */
  readonly place: string
  readonly slow?: boolean
  /** The button that shows this play as running; a play without one still ends the play before it. */
  readonly key?: string
  /**
   * A voice for this play only (a sample in the settings); without it the app's voice is used. A sample is never read by
   * another voice: when the phone refuses this one the play fails, so the listener is not told a voice it did not hear.
   */
  readonly voiceId?: string
}

/** What the engine reports of a play or of a try that gave no transcript, for the log. It carries the length of the text, never the text, and never what was said. */
export type VoiceLog =
  | { readonly kind: 'play'; readonly place: string; readonly voiceId: string | null; readonly status: SpeakStatus; readonly length: number; readonly slow: boolean }
  | { readonly kind: 'fallback'; readonly place: string; readonly reason: 'voice-failed'; readonly voiceId: string }
  | { readonly kind: 'listen'; readonly status: RecognizeResult['status']; readonly reason: 'not-ready' | 'failed-call' | null }
  | { readonly kind: 'sample-failed'; readonly place: string; readonly voiceId: string; readonly status: SpeakStatus }

export interface VoiceEngine {
  readonly speak: (text: string, request: SpeakRequest) => Promise<SpeakStatus>
  readonly stopSpeaking: () => void
  readonly listen: (hints: readonly string[]) => Promise<RecognizeResult>
  readonly cancelListening: () => void
  readonly openPermissionSettings: () => Promise<void>
  /** The provider is on screen (again: a development double mount ends with a dispose, then attaches once more). */
  readonly attach: () => void
  /** The provider went away: what is playing stops, what is listening is cancelled, and every call after it does nothing. */
  readonly dispose: () => void
}

export interface EngineSource {
  /** The host's hooks as of now: they change identity with its renders, so a call reads the latest. */
  readonly host: () => HostVoice
  /** The language tag as of now, or null with no course. */
  readonly tag: () => string | null
  /** The phone's answer changes what it can do (a refusal, a missing language): ask again. */
  readonly onRecheck: () => void
  /** The voice the app speaks with as of now, or null when the phone is left to choose. */
  readonly voiceId: () => string | null
  /** What is playing, shared by every play button. */
  readonly playback: Playback
  readonly log: (event: VoiceLog) => void
}

/**
 * The calls the app makes on the phone's voice. The functions never change identity, so an effect that depends on one
 * does not run again when the phone's status changes; after `dispose` they are harmless no-ops.
 */
export function createVoiceEngine({ host, tag, onRecheck, voiceId, playback, log }: EngineSource): VoiceEngine {
  let alive = true
  const say = (text: string, language: string, slow: boolean, voice: string | null): Promise<SpeakStatus> =>
    host()
      .output.speak({ text, language, ...(voice === null ? {} : { voiceId: voice }), ...(slow ? { rate: SLOW_RATE } : {}) })
      .catch((): SpeakStatus => 'error')
  return {
    speak: async (text, { place, slow = false, key, voiceId: sample }) => {
      const language = tag()
      if (!alive || language === null) return 'error'
      const ticket = playback.start(key ?? null)
      const wanted = sample ?? voiceId()
      let used = wanted
      let status = await say(text, language, slow, wanted)
      // A voice the phone refuses (it was removed since it was listed) is not a reason to stay silent: the phone's own choice
      // reads it. Not for a sample: it exists to say which voice is heard, so another voice in its place would lie.
      if (status === 'error' && sample === undefined && wanted !== null && alive && playback.holds(ticket)) {
        log({ kind: 'fallback', place, reason: 'voice-failed', voiceId: wanted })
        used = null
        status = await say(text, language, slow, null)
      }
      playback.end(ticket)
      if (sample !== undefined && (status === 'error' || status === 'busy')) log({ kind: 'sample-failed', place, voiceId: sample, status })
      log({ kind: 'play', place, voiceId: used, status, length: text.length, slow })
      return status
    },
    stopSpeaking: () => {
      if (!alive) return
      playback.clear()
      host().output.stop()
    },
    listen: async (hints) => {
      const language = tag()
      if (!alive) return { status: 'cancelled' }
      if (language === null) return { status: 'error' }
      const answer = await host()
        .input.recognizeOnce({ language, maxAlternatives: 3, hints })
        .catch((): null => null)
      const result: RecognizeResult = answer ?? { status: 'error' }
      if (result.status !== 'heard') log({ kind: 'listen', status: result.status, reason: answer === null ? 'failed-call' : isNotReady(answer) ? 'not-ready' : null })
      // A refusal or a language the phone cannot recognise changes what the phone can do: say it to the rest of the app.
      if (alive && (result.status === 'permission-denied' || result.status === 'language-missing' || result.status === 'not-supported')) onRecheck()
      return result
    },
    cancelListening: () => {
      if (alive) host().input.cancel()
    },
    openPermissionSettings: async () => {
      if (alive) await host().input.openPermissionSettings().catch(() => undefined)
    },
    attach: () => {
      alive = true
    },
    dispose: () => {
      if (!alive) return
      const { output, input } = host()
      input.cancel()
      output.stop()
      playback.clear()
      alive = false
    },
  }
}
