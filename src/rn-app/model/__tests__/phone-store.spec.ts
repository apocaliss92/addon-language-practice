import { describe, expect, it } from 'vitest'
import { keysOf } from '../../../shared/layout.js'
import { addWords, emptyProgress, reviewWord, type Progress } from '../../../shared/progress.js'
import { ackOf, diffOps } from '../../../shared/progress-ops.js'
import { serialiseState } from '../../../shared/local-state.js'
import { RATING } from '../../../shared/fsrs.js'
import { applyLocalChange, type SyncPort, type SyncState } from '../../../shared/sync.js'
import { finishLesson } from '../../../shared/__tests__/fixtures.js'
import { cleanLeftovers, legacyKeysOf, leavePair, loadPair, migrateLegacy, persistPair, type KeyValues } from '../phone-store.js'

const NOW = new Date('2026-03-10T08:00:00.000Z')
let counter = 0
const newId = (): string => `id${(counter += 1)}`

interface Fake extends KeyValues {
  readonly data: Map<string, string>
  readonly log: string[]
  failWhen: (key: string) => boolean
}

function fake(initial: Record<string, string> = {}): Fake {
  const data = new Map(Object.entries(initial))
  const log: string[] = []
  const store: Fake = {
    data,
    log,
    failWhen: () => false,
    getItem: async (key) => data.get(key) ?? null,
    setItem: async (key, value) => {
      if (store.failWhen(key)) throw new Error('no space left')
      log.push(`set ${key}`)
      data.set(key, value)
    },
    removeItem: async (key) => {
      log.push(`remove ${key}`)
      data.delete(key)
    },
  }
  return store
}

const words = (n: number): Progress => addWords(emptyProgress('en-it', NOW), Array.from({ length: n }, (_, i) => ({ id: `word-${i}` })), NOW)
const stateOf = (progress: Progress): SyncState => ({ progress, outbox: diffOps(emptyProgress(progress.pair, NOW), progress, newId) })

describe('the phone layout', () => {
  it('writes the outbox first, then only the shards that changed, then the head', async () => {
    const store = fake()
    const first = stateOf(words(100))
    expect(await persistPair(store, null, first)).toEqual([])
    store.log.length = 0
    const next = applyLocalChange(first, reviewWord(first.progress, 'word-7', RATING.good, new Date('2026-03-11T08:00:00.000Z'), 'UTC'), newId)
    expect(await persistPair(store, first, next)).toEqual([])
    expect(store.log[0]).toBe(`set ${keysOf('en-it').outbox}`)
    expect(store.log.at(-1)).toBe(`set ${keysOf('en-it').head}`)
    expect(store.log.filter((l) => l.includes(':c'))).toHaveLength(1)
  })

  it('reads back what it wrote', async () => {
    const store = fake()
    const state = stateOf(finishLesson(words(40), 'l1', 0.9, NOW, 'UTC'))
    await persistPair(store, null, state)
    const loaded = await loadPair(store, 'en-it', NOW, 'UTC', newId)
    expect(loaded.migrate).toBe(false)
    expect(loaded.state.progress.completed['l1']?.best).toBe(0.9)
    expect(Object.keys(loaded.state.progress.cards)).toHaveLength(40)
    expect(loaded.state.outbox).toEqual(state.outbox)
  })

  it('a write that fails for lack of space is reported, loses nothing in memory and does not throw', async () => {
    const store = fake()
    const state = stateOf(words(40))
    store.failWhen = (key) => key.includes(':c')
    const failed = await persistPair(store, null, state)
    expect(failed.length).toBeGreaterThan(0)
    expect(failed.every((k) => k.includes(':c'))).toBe(true)
    // the queue is on the phone, so the answer still reaches the hub on the next sync
    expect(store.data.has(keysOf('en-it').outbox)).toBe(true)
    expect(state.progress.cards['word-3']).toBeDefined()
  })
})

describe('the one-time move of the old keys', () => {
  const old = (): Record<string, string> => ({ 'state:en-it': serialiseState(stateOf(finishLesson(words(30), 'l1', 0.8, NOW, 'UTC'))) })

  it('writes every new key, then removes the old ones', async () => {
    const store = fake(old())
    const loaded = await loadPair(store, 'en-it', NOW, 'UTC', newId)
    expect(loaded.migrate).toBe(true)
    expect(await migrateLegacy(store, 'en-it', loaded, () => undefined)).toBe(true)
    expect(store.data.has('state:en-it')).toBe(false)
    const again = await loadPair(store, 'en-it', NOW, 'UTC', newId)
    expect(again.migrate).toBe(false)
    expect(Object.keys(again.state.progress.cards)).toHaveLength(30)
    expect(again.state.progress.completed['l1']).toBeDefined()
  })

  it('keeps the old keys when a new shard cannot be written', async () => {
    const store = fake(old())
    const loaded = await loadPair(store, 'en-it', NOW, 'UTC', newId)
    store.failWhen = (key) => key.includes(':c')
    expect(await migrateLegacy(store, 'en-it', loaded, () => undefined)).toBe(false)
    expect(store.data.has('state:en-it')).toBe(true)
    expect(store.log.filter((l) => l.startsWith('remove'))).toEqual([])
  })

  it('keeps the old keys when the raw copy of a v1 document cannot be written', async () => {
    const v1 = { pair: 'en-it', level: 'A1', completed: { l1: { score: 0.7, at: '2026-03-01T08:00:00.000Z' } }, cards: {}, streak: { count: 1, lastDay: '2026-03-09' }, updatedAt: '2026-03-09T08:00:00.000Z' }
    const store = fake({ 'progress:en-it': JSON.stringify(v1) })
    const loaded = await loadPair(store, 'en-it', NOW, 'UTC', newId)
    expect(loaded.keepRaw).not.toBeNull()
    store.failWhen = (key) => key.startsWith('progress-raw:')
    expect(await migrateLegacy(store, 'en-it', loaded, () => undefined)).toBe(false)
    expect(store.data.has('progress:en-it')).toBe(true)
    expect(store.log.filter((l) => l.startsWith('remove'))).toEqual([])
    store.failWhen = () => false
    expect(await migrateLegacy(store, 'en-it', loaded, () => undefined)).toBe(true)
    expect([...store.data.keys()].some((k) => k.startsWith('progress-raw:'))).toBe(true)
    expect(store.data.has('progress:en-it')).toBe(false)
  })

  it('names every old key of a pair', () => {
    expect(legacyKeysOf('en-it')).toEqual(['state:en-it', 'progress:en-it', 'outbox:en-it'])
  })
})

describe('leaving a pair', () => {
  const unsent = async (store: Fake): Promise<void> => {
    await persistPair(store, null, stateOf(words(20)))
  }
  const okPort: SyncPort = {
    fetch: async () => ({ progress: null, notModified: false }),
    send: async (_pair, ops) => ackOf(emptyProgress('en-it', NOW), ops.length),
  }

  it('removes the pair from the phone once the hub has taken every change', async () => {
    const store = fake()
    await unsent(store)
    expect(await leavePair(store, 'en-it', okPort, newId, NOW, 'UTC')).toBe(true)
    expect([...store.data.keys()].filter((k) => k.startsWith('p3:en-it'))).toEqual([])
  })

  it('keeps the pair while the hub is unreachable', async () => {
    const store = fake()
    await unsent(store)
    const down: SyncPort = { fetch: async () => { throw new Error('offline') }, send: async () => { throw new Error('offline') } }
    expect(await leavePair(store, 'en-it', down, newId, NOW, 'UTC')).toBe(false)
    expect(store.data.has(keysOf('en-it').head)).toBe(true)
    expect(Object.keys((await loadPair(store, 'en-it', NOW, 'UTC', newId)).state.progress.cards)).toHaveLength(20)
  })

  it('keeps the pair while a change is still unsent', async () => {
    const store = fake()
    await unsent(store)
    const refuses: SyncPort = { ...okPort, send: async () => { throw new Error('503') } }
    expect(await leavePair(store, 'en-it', refuses, newId, NOW, 'UTC')).toBe(false)
    expect(store.data.has(keysOf('en-it').head)).toBe(true)
  })
})

describe('what the earlier build left behind', () => {
  it('removes the stored level files, the catalog, the placement tests and the Wi-Fi switch, and nothing else', async () => {
    const store = fake({
      ids: JSON.stringify(['en-it-a1', 'en-it-a2']),
      'module:en-it-a1': '{}',
      'module:en-it-a2': '{}',
      catalog: JSON.stringify({ levels: [{ pair: 'en-it' }, { pair: 'de-it' }] }),
      'placement:en-it': '{}',
      'placement:de-it': '{}',
      'wifi-only': 'true',
      pair: 'en-it',
      'p3:en-it:head': '{}',
    })
    await cleanLeftovers(store)
    expect([...store.data.keys()].sort()).toEqual(['p3:en-it:head', 'pair'])
  })

  it('does nothing on a clean phone', async () => {
    const store = fake({ pair: 'en-it' })
    await cleanLeftovers(store)
    expect([...store.data.keys()]).toEqual(['pair'])
  })
})
