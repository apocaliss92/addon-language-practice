import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { KitSpeechInput, KitSpeechOutput, RecognizeResult } from '@dominevo/viewer-kit'
import { answeredAs, ASK_TIMEOUT_MS, askAvailability, createVoiceEngine, hookOrStandIn, NO_INPUT, NO_OUTPUT, type HostVoice } from '../engine.js'
import { createListenGuard } from '../listen-guard.js'
import { UNKNOWN_VOICE, type VoiceStatus } from '../status.js'


function deferred<T>(): { readonly promise: Promise<T>; readonly resolve: (value: T) => void } {
  let resolve: (value: T) => void = () => undefined
  const promise = new Promise<T>((r) => {
    resolve = r
  })
  return { promise, resolve }
}

describe('a host without the speech hooks (host API 22)', () => {
  it('uses the stand-in, which says not supported to everything', async () => {
    const standIn = (): KitSpeechOutput => NO_OUTPUT
    expect(hookOrStandIn(undefined, standIn)).toBe(standIn)
    const hook = (): KitSpeechOutput => ({ ...NO_OUTPUT, revision: 3 })
    expect(hookOrStandIn(hook, standIn)).toBe(hook)
    expect(await NO_OUTPUT.availability('de-DE')).toBe('not-supported')
    expect(await NO_INPUT.availability('de-DE')).toBe('not-supported')
    expect(await NO_INPUT.recognizeOnce({ language: 'de-DE' })).toEqual({ status: 'not-supported' })
  })

  it('is asked, answers not supported, and nothing is read as absent before it answered', async () => {
    const published: VoiceStatus[] = []
    askAvailability({ tag: 'de-DE', output: NO_OUTPUT, input: NO_INPUT, previous: UNKNOWN_VOICE, publish: (s) => published.push(s), warn: () => undefined })
    await vi.waitFor(() => expect(published).toEqual([{ speak: 'unsupported', listen: 'unsupported' }]))
  })
})

describe('asking the phone', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  const slowHost = (): { readonly output: KitSpeechOutput; readonly input: KitSpeechInput; readonly answer: () => void } => {
    const out = deferred<'available'>()
    const inp = deferred<'available'>()
    return {
      output: { ...NO_OUTPUT, availability: () => out.promise },
      input: { ...NO_INPUT, availability: () => inp.promise },
      answer: () => {
        out.resolve('available')
        inp.resolve('available')
      },
    }
  }

  it('counts what has not answered after 3 s as not supported, then takes the late answer', async () => {
    const host = slowHost()
    const published: VoiceStatus[] = []
    askAvailability({ tag: 'de-DE', output: host.output, input: host.input, previous: UNKNOWN_VOICE, publish: (s) => published.push(s), warn: () => undefined })
    await vi.advanceTimersByTimeAsync(ASK_TIMEOUT_MS - 1)
    expect(published).toEqual([])
    await vi.advanceTimersByTimeAsync(1)
    expect(published).toEqual([{ speak: 'unsupported', listen: 'unsupported' }])
    host.answer()
    await vi.advanceTimersByTimeAsync(0)
    expect(published[1]).toEqual({ speak: 'ready', listen: 'ready' })
  })

  it('keeps what a state already said when the wait runs out', () => {
    expect(answeredAs({ speak: 'ready', listen: 'unknown' })).toEqual({ speak: 'ready', listen: 'unsupported' })
  })

  it('does not overwrite an answer with the timeout', async () => {
    const host = slowHost()
    const published: VoiceStatus[] = []
    askAvailability({ tag: 'de-DE', output: host.output, input: host.input, previous: UNKNOWN_VOICE, publish: (s) => published.push(s), warn: () => undefined })
    host.answer()
    await vi.advanceTimersByTimeAsync(ASK_TIMEOUT_MS * 2)
    expect(published).toEqual([{ speak: 'ready', listen: 'ready' }])
  })

  it('asks again on a new revision: the first question ends and its late answer is ignored', async () => {
    const first = slowHost()
    const second = slowHost()
    const published: VoiceStatus[] = []
    const end = askAvailability({ tag: 'de-DE', output: first.output, input: first.input, previous: UNKNOWN_VOICE, publish: (s) => published.push(s), warn: () => undefined })
    end()
    askAvailability({ tag: 'de-DE', output: second.output, input: second.input, previous: UNKNOWN_VOICE, publish: (s) => published.push(s), warn: () => undefined })
    first.answer()
    await vi.advanceTimersByTimeAsync(0)
    expect(published).toEqual([])
    second.answer()
    await vi.advanceTimersByTimeAsync(0)
    expect(published).toEqual([{ speak: 'ready', listen: 'ready' }])
  })

  it('says a failed question as not supported, and logs why', async () => {
    const warned: string[] = []
    const published: VoiceStatus[] = []
    askAvailability({ tag: 'de-DE', output: { availability: () => Promise.reject(new Error('boom')) }, input: NO_INPUT, previous: UNKNOWN_VOICE, publish: (s) => published.push(s), warn: (r) => warned.push(r) })
    await vi.advanceTimersByTimeAsync(0)
    expect(warned).toEqual(['boom'])
    expect(published).toEqual([{ speak: 'unsupported', listen: 'unsupported' }])
  })
})

describe('the calls of the voice engine', () => {
  const host = (over: { readonly stop?: () => void; readonly cancel?: () => void; readonly recognize?: () => Promise<RecognizeResult> } = {}): HostVoice => ({
    output: { ...NO_OUTPUT, stop: over.stop ?? (() => undefined), speak: async () => 'done' },
    input: { ...NO_INPUT, cancel: over.cancel ?? (() => undefined), recognizeOnce: over.recognize ?? (async () => ({ status: 'nothing-heard' })) },
  })

  it('keeps the same functions for the whole life of the provider', () => {
    const engine = createVoiceEngine({ host: () => host(), tag: () => 'de-DE', onRecheck: () => undefined })
    const { speak, stopSpeaking, listen, cancelListening } = engine
    expect([engine.speak, engine.stopSpeaking, engine.listen, engine.cancelListening]).toEqual([speak, stopSpeaking, listen, cancelListening])
  })

  it('reads the tag and the host as they are at the moment of the call', async () => {
    let tag: string | null = 'de-DE'
    const heard: string[] = []
    const engine = createVoiceEngine({ host: () => ({ ...host(), input: { ...NO_INPUT, recognizeOnce: async ({ language }) => (heard.push(language), { status: 'nothing-heard' }) } }), tag: () => tag, onRecheck: () => undefined })
    await engine.listen(['x'])
    tag = 'nl-NL'
    await engine.listen(['x'])
    expect(heard).toEqual(['de-DE', 'nl-NL'])
    tag = null
    expect(await engine.listen(['x'])).toEqual({ status: 'error' })
    expect(await engine.speak('x')).toBe('error')
  })

  it('asks again when the phone refuses or lacks the language', async () => {
    let rechecks = 0
    const engine = createVoiceEngine({ host: () => host({ recognize: async () => ({ status: 'permission-denied' }) }), tag: () => 'de-DE', onRecheck: () => rechecks++ })
    await engine.listen(['x'])
    expect(rechecks).toBe(1)
  })

  it('does nothing after the provider unmounted, and stops what was running when it did', async () => {
    const calls: string[] = []
    const pending = deferred<RecognizeResult>()
    let rechecks = 0
    const engine = createVoiceEngine({
      host: () => host({ stop: () => calls.push('stop'), cancel: () => calls.push('cancel'), recognize: () => pending.promise }),
      tag: () => 'de-DE',
      onRecheck: () => rechecks++,
    })
    const waiting = engine.listen(['x'])
    engine.dispose()
    expect(calls).toEqual(['cancel', 'stop'])
    pending.resolve({ status: 'permission-denied' })
    await waiting
    expect(rechecks).toBe(0)
    expect(await engine.listen(['x'])).toEqual({ status: 'cancelled' })
    expect(await engine.speak('x')).toBe('error')
    engine.stopSpeaking()
    engine.cancelListening()
    await engine.openPermissionSettings()
    expect(calls).toEqual(['cancel', 'stop'])
  })

  it('works again when the provider is attached once more', async () => {
    const engine = createVoiceEngine({ host: () => host(), tag: () => 'de-DE', onRecheck: () => undefined })
    engine.dispose()
    engine.attach()
    expect(await engine.speak('x')).toBe('done')
  })
})

describe('a recognition that outlives its exercise', () => {
  it('is used once, by the exercise that asked', () => {
    const guard = createListenGuard()
    guard.open('ex-1')
    const ticket = guard.begin()
    expect(guard.take(ticket)).toBe(true)
    expect(guard.take(ticket)).toBe(true)
    expect(guard.close()).toBe(false)
  })

  it('is ignored when the exercise left, and says a try was waiting', () => {
    const guard = createListenGuard()
    guard.open('ex-1')
    const ticket = guard.begin()
    expect(guard.close()).toBe(true)
    expect(guard.take(ticket)).toBe(false)
  })

  it('is ignored when another exercise is on screen', () => {
    const guard = createListenGuard()
    guard.open('ex-1')
    const ticket = guard.begin()
    guard.open('ex-2')
    expect(guard.take(ticket)).toBe(false)
    const next = guard.begin()
    expect(guard.take(next)).toBe(true)
  })

  it('is ignored when a newer try started', () => {
    const guard = createListenGuard()
    guard.open('ex-1')
    const old = guard.begin()
    const fresh = guard.begin()
    expect(guard.take(old)).toBe(false)
    expect(guard.take(fresh)).toBe(true)
  })

  it('takes nothing before an exercise is open', () => {
    const guard = createListenGuard()
    expect(guard.take({ serial: 0, exerciseId: '' })).toBe(false)
  })
})

