/**
 * The screens with the parts that use a language model switched off and on (`shared/ai-features.ts`).
 * Settings is the only screen that offers one: the extra lesson.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { createElement } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { EN, IT } from '../i18n/index.js'
import { SettingsPanel } from '../SettingsPanel.js'
import { render, type Screen } from '../test-kit/render.js'
import { host } from '../test-kit/viewer-kit.js'
import { resetWorld, world } from '../test-kit/world.js'

const flag = vi.hoisted(() => ({ on: false }))
vi.mock('../../shared/ai-features.js', () => ({
  get AI_FEATURES_ENABLED() {
    return flag.on
  },
}))
vi.mock('react', async (original) => (await import('../test-kit/hooks.js')).reactWithTestHooks(original))
vi.mock('../practice.js', async () => {
  const { practiceOfWorld, world: now } = await import('../test-kit/world.js')
  return {
    usePractice: () => ({ ...(practiceOfWorld() as object), ready: true, pairs: [now.pair, 'en-it'], downloads: null, unitRefs: [], syncPending: false, saveFailed: false, choosePair: () => undefined }),
  }
})
vi.mock('../voice.js', () => ({ useVoice: () => ({ status: { speak: 'ready', listen: 'ready' }, settled: true, caps: {} }) }))
vi.mock('../today/use-review-draft.js', () => ({ useReviewDraft: () => null }))

type Language = 'en' | 'it'
const APP_CATALOGS: Readonly<Record<Language, Readonly<Record<string, string>>>> = { en: EN.strings, it: IT.strings }

/** Every string only the extra lesson says, in the language of the screen. */
const extraStrings = (language: Language): readonly string[] =>
  Object.entries(APP_CATALOGS[language])
    .filter(([key]) => /^more\.(extra|topic|creat|refused)/.test(key))
    .map(([, value]) => value)

/** Words that give a model away, in a string added later under any key. */
const OF_A_MODEL = /\bAI\b|\bIA\b|\bmodel\b|language model|modello|artificial|extra lesson|lezione extra/i

const settings = (): Screen => render(createElement(SettingsPanel))

/** The kinds and the texts of what is drawn, in order. */
const shape = (screen: Screen): readonly string[] => screen.nodes().map((node) => `${node.type}:${String(node.props['title'] ?? node.props['label'] ?? '')}`)

describe.each(['en', 'it'] as const)('Settings in %s', (language) => {
  beforeEach(() => {
    flag.on = false
    resetWorld()
    host.language = language
  })

  it.each([
    ['no level yet', null],
    ['a level', 'A1'],
  ] as const)('says nothing of a model while switched off (%s)', (_name, level) => {
    world.progress = { ...world.progress, level }
    const screen = settings()
    const text = screen.text()
    for (const said of extraStrings(language)) expect(text).not.toContain(said)
    expect(text).not.toMatch(OF_A_MODEL)
    expect(screen.ofType('Button')).toEqual([])
    // What stood beside it stays.
    expect(text).toContain(APP_CATALOGS[language]['more.languageSection'])
    expect(text).toContain(APP_CATALOGS[language]['more.syncSection'])
    expect(text).toContain(APP_CATALOGS[language]['more.synced'])
  })

  it('has the extra lesson when switched on, and off takes away exactly that', () => {
    flag.on = true
    const on = shape(settings())
    const title = APP_CATALOGS[language]['more.extraSection']
    expect(on).toContain(`Section:${title}`)
    expect(on).toContain(`Button:${APP_CATALOGS[language]['more.create']}`)
    flag.on = false
    const off = shape(settings())
    const start = on.indexOf(`Section:${title}`)
    const removed = on.length - off.length
    expect(removed).toBeGreaterThanOrEqual(4)
    expect([...on.slice(0, start), ...on.slice(start + removed)]).toEqual(off)
  })

  it('leaves no empty box behind', () => {
    const empty = settings()
      .nodes()
      .filter((node) => (node.type === 'View' || node.type === 'Section') && node.children.length === 0)
    expect(empty).toEqual([])
  })
})

/** A screen that asked a model from somewhere else would not be covered above: there is one such place. */
describe('where the app asks a model', () => {
  const root = new URL('../', import.meta.url)
  const sources = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter((file) => /\.tsx?$/.test(file) && !/__tests__|test-kit/.test(file))
  const using = (pattern: RegExp): readonly string[] => sources.filter((file) => pattern.test(readFileSync(new URL(file, root), 'utf8'))).sort()

  it('is the extra lesson alone, reached from Settings alone', () => {
    expect(using(/\.extraLesson\(/)).toEqual(['extra-lesson.tsx'])
    // The second file is the hook itself.
    expect(using(/useExtraLesson\(\)/)).toEqual(['SettingsPanel.tsx', 'extra-lesson.tsx'])
  })

  it('has no other string that names one', () => {
    for (const language of ['en', 'it'] as const) {
      const elsewhere = Object.entries(APP_CATALOGS[language]).filter(([key, value]) => !key.startsWith('more.') && OF_A_MODEL.test(value))
      expect(elsewhere).toEqual([])
    }
  })
})
