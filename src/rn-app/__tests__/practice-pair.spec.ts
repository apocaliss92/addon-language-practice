/** The pair changes while the first sync is still under way, as a tap on a reminder about another pair does (planning#1504). */
import { createElement } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Catalog, CatalogLevel } from '../../shared/content-schema.js'
import { addWords, emptyProgress, type Progress } from '../../shared/progress.js'
import { ackOf } from '../../shared/progress-ops.js'
import type { FetchedProgress } from '../../shared/sync.js'
import { PracticeProvider, usePractice, type Practice } from '../practice.js'
import { render } from '../test-kit/render.js'
import { resetHost } from '../test-kit/viewer-kit.js'

const hub = vi.hoisted((): { api: unknown } => ({ api: null }))
vi.mock('react', async (original) => (await import('../test-kit/hooks.js')).reactWithTestHooks(original))
vi.mock('../api.js', async (original) => ({ ...(await original<object>()), useLanguageApi: () => hub.api }))
// A host with no file system: nothing is kept on the phone but the progress.
vi.mock('../use-file-store.js', () => ({ useFileStore: () => null }))

const NOW = new Date('2026-03-09T19:10:00.000Z')
const levelOf = (from: 'it' | 'en', to: 'de' | 'it'): CatalogLevel => ({
  pair: `${from}-${to}`, from, to, level: 'A1', title: 'A1', version: '1.0.0', index: { bytes: 1, hash: '0000000000000001' },
  units: [{ id: 'unit', bytes: 1, hash: 'aaaaaaaaaaaaaaaa', lessons: 1, exercises: 1, items: 1 }],
  idioms: null,
})
const catalog: Catalog = { schemaVersion: 2, generatedAt: '2026-01-01T00:00:00Z', levels: [levelOf('it', 'de'), levelOf('en', 'it')], placements: [], grammars: [], stories: [] }
const onHub = (pair: string): Progress => ({ ...addWords(emptyProgress(pair, NOW), [{ id: `${pair}-word:recognise` }], NOW), rev: 5 })

const seen: { practice: Practice | null } = { practice: null }
function Probe(): null {
  seen.practice = usePractice()
  return null
}
const practice = (): Practice => {
  if (seen.practice === null) throw new Error('nothing was drawn')
  return seen.practice
}

describe('a pair chosen while the first sync is under way', () => {
  beforeEach(() => {
    resetHost()
    seen.practice = null
  })

  it('is compared with the hub in its turn, and said to be only then', async () => {
    const waiting = new Map<string, () => void>()
    hub.api = {
      catalog: async () => catalog,
      files: { index: async () => Promise.reject(new Error('offline')), unit: async () => Promise.reject(new Error('offline')), idioms: async () => Promise.reject(new Error('offline')) },
      stories: {},
      choice: async () => 'it-de',
      chooseOnHub: async () => undefined,
      progress: (pair: string): Promise<FetchedProgress> => new Promise((resolve) => waiting.set(pair, () => resolve({ progress: onHub(pair), notModified: false }))),
      sendOps: async (pair: string) => ackOf(onHub(pair), 0),
    }
    const screen = render(createElement(PracticeProvider, null, createElement(Probe)))
    await screen.settle()
    expect([...waiting.keys()]).toEqual(['it-de'])
    expect(practice().comparedPair).toBeNull()

    practice().choosePair('en-it')
    await screen.settle()
    expect(practice()).toMatchObject({ pair: 'en-it', comparedPair: null })
    waiting.get('it-de')?.()
    await screen.settle()
    expect([...waiting.keys()]).toContain('en-it')
    expect(practice().comparedPair).toBeNull()

    waiting.get('en-it')?.()
    await screen.settle()
    expect(practice().comparedPair).toBe('en-it')
    expect(Object.keys(practice().progress?.cards ?? {})).toEqual(['en-it-word:recognise'])
  })
})
