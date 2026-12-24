import { createElement } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fire, render, type Screen } from '../test-kit/render.js'
import { renderState } from '../test-kit/hooks.js'
import { resetWorld } from '../test-kit/world.js'
import * as make from '../model/__tests__/make.js'
import { startSession } from '../model/session.js'
import { ExerciseStage } from '../player/ExerciseStage.js'
import { VoiceProvider } from '../voice.js'

/** The phone of the spec: what it says it can do, what a try gives, and how often the app came back to the screen. */
const phone = vi.hoisted(() => ({
  availability: 'available' as string,
  detail: null as null | (() => Promise<unknown>),
  result: { status: 'heard', transcript: 'Guten Tag', alternatives: [] } as object,
  revision: 0,
  logged: [] as unknown[][],
}))

vi.mock('react', async (original) => (await import('../test-kit/hooks.js')).reactWithTestHooks(original))
vi.mock('../practice.js', async () => ({ usePractice: (await import('../test-kit/world.js')).practiceOfWorld }))
vi.mock('@dominevo/viewer-kit', async (original) => ({
  ...(await original<object>()),
  logger: { debug: () => undefined, info: (...line: unknown[]) => phone.logged.push(line), warn: () => undefined, error: () => undefined },
  useSpeechOutput: () => ({ revision: phone.revision, availability: async () => 'available', voices: async () => [], speak: async () => 'done', stop: () => undefined }),
  useSpeechInput: () => ({
    revision: phone.revision,
    availability: async () => phone.availability,
    ...(phone.detail === null ? {} : { availabilityDetail: phone.detail }),
    recognizeOnce: async () => phone.result,
    cancel: () => undefined,
    openPermissionSettings: async () => undefined,
  }),
}))

const exercise = make.pronunciation('p', 'Guten Tag', 'Buongiorno')
const stored: unknown[] = []

async function open(): Promise<Screen> {
  const stage = createElement(ExerciseStage, { exercise, session: startSession([exercise], [], 1), language: 'de', seed: 's', silent: false, saving: null, onStore: (step) => stored.push(step), onAdvance: () => undefined, onSettle: () => undefined, onSkip: (group) => stored.push(group) })
  const screen = render(createElement(VoiceProvider, { tag: 'de-DE', children: stage }))
  await screen.settle()
  return screen
}

const speak = async (screen: Screen): Promise<void> => {
  fire(screen.get('speak-mic'), 'onPress')
  await screen.settle()
}

describe('speaking on a phone that is not ready for it', () => {
  beforeEach(() => {
    resetWorld()
    stored.length = 0
    phone.logged.length = 0
    phone.availability = 'language-missing'
    phone.detail = async () => ({ status: phone.availability, reason: 'not-ready' })
    phone.result = { status: 'language-missing', reason: 'not-ready' }
    phone.revision = 0
  })

  it('says what to turn on, for an iPhone and for Android, and offers Try again and Skip before any try', async () => {
    const screen = await open()
    expect(screen.find('speak-not-ready')).not.toBeNull()
    expect(screen.text()).toContain('Impostazioni → Generali → Tastiera')
    expect(screen.text()).toContain('aggiungi la tastiera Tedesco')
    expect(screen.text()).toContain('Android')
    expect(screen.get('speak-mic').props['accessibilityLabel']).toBe('Riprova')
    expect(screen.find('skip-speaking')).not.toBeNull()
  })

  it('a try that finds the phone not ready keeps the exercise, stores nothing, and can be made again', async () => {
    const screen = await open()
    await speak(screen)
    expect(screen.find('speak-not-ready')).not.toBeNull()
    expect(screen.find('speak-unavailable')).toBeNull()
    expect(stored).toEqual([])
    phone.result = { status: 'heard', transcript: 'Guten Tag', alternatives: [] }
    await speak(screen)
    expect(stored).toHaveLength(1)
    expect(screen.find('speak-not-ready')).toBeNull()
  })

  it('a permission never asked comes first: the phone is found not ready by the first try only', async () => {
    phone.availability = 'permission-needed'
    const screen = await open()
    expect(screen.find('speak-not-ready')).toBeNull()
    await speak(screen)
    expect(screen.find('speak-not-ready')).not.toBeNull()
  })

  it('asks again when the app comes back to the screen, and the explanation goes once the phone is ready', async () => {
    const screen = await open()
    await speak(screen)
    phone.availability = 'available'
    phone.revision = 1
    renderState.markDirty()
    await screen.settle()
    expect(screen.find('speak-not-ready')).toBeNull()
    expect(screen.get('speak-mic').props['accessibilityLabel']).toBe('Parla')
  })

  it('an older viewer, that gives no reason, says the phone does not recognise the language, as before', async () => {
    phone.detail = null
    phone.result = { status: 'language-missing' }
    const screen = await open()
    expect(screen.find('speak-not-ready')).toBeNull()
    await speak(screen)
    expect(screen.find('speak-unavailable')).not.toBeNull()
    expect(screen.find('speak-mic')).toBeNull()
  })

  it('logs a try with no transcript, with its status and reason, and never a word of what was said', async () => {
    const screen = await open()
    await speak(screen)
    expect(phone.logged).toContainEqual(['language-practice', 'listen', { status: 'language-missing', reason: 'not-ready' }])
    phone.logged.length = 0
    phone.result = { status: 'heard', transcript: 'Guten Tag', alternatives: [] }
    await speak(screen)
    expect(phone.logged.filter((line) => line[1] === 'listen')).toEqual([])
    expect(JSON.stringify(phone.logged)).not.toContain('Guten')
  })
})
