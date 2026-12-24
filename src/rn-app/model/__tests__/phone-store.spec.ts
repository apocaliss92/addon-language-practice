import { describe, expect, it } from 'vitest'
import { keysOf } from '../../../shared/layout.js'
import { addWords, emptyProgress, reviewWord, writeNote, type Progress } from '../../../shared/progress.js'
import { OP_KINDS, ackOf, diffOps, type ProgressOp } from '../../../shared/progress-ops.js'
import { serialiseState } from '../../../shared/local-state.js'
import { RATING } from '../../../shared/fsrs.js'
import { applyLocalChange, OpsRejected, runSync, type SyncPort, type SyncState } from '../../../shared/sync.js'
import { placeInStory } from '../../../shared/story-progress.js'
import { finishLesson } from '../../../shared/__tests__/fixtures.js'
import { cleanLeftovers, cleanOrphans, legacyKeysOf, leavePair, loadPair, migrateLegacy, persistPair, type KeyValues } from '../phone-store.js'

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
    expect((await persistPair(store, null, first)).failed).toEqual([])
    store.log.length = 0
    const next = applyLocalChange(first, reviewWord(first.progress, 'word-7', RATING.good, new Date('2026-03-11T08:00:00.000Z'), 'UTC'), newId)
    expect((await persistPair(store, first, next)).failed).toEqual([])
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

  it('reads back the place in a story', async () => {
    const store = fake()
    await persistPair(store, null, stateOf(placeInStory(words(1), 'the-key', { chapter: 'the-key-one', paragraph: 3 }, NOW)))
    expect((await loadPair(store, 'en-it', NOW, 'UTC', newId)).state.progress.stories['the-key']).toMatchObject({ chapter: 'the-key-one', paragraph: 3 })
  })

  it('a write that fails for lack of space is reported, loses nothing in memory and does not throw', async () => {
    const store = fake()
    const state = stateOf(words(40))
    store.failWhen = (key) => key.includes(':c')
    const { failed } = await persistPair(store, null, state)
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

describe('leaving a pair with a note the hub cannot take yet', () => {
  /** The phone and the hub agree on everything, at this revision, but for the note written since. */
  const synced: Progress = { ...words(3), rev: 3 }
  const noted = (): Progress => {
    const next = writeNote(synced, 'w1', 'come il cane di Anna', NOW)
    if (next === null) throw new Error('full')
    return next
  }
  /** A hub from before notes refuses a batch with one and says nothing of what it takes; an updated one says it. */
  const hub = (taken: ProgressOp[], updated: boolean): SyncPort => ({
    fetch: async (_pair, rev) => ({ progress: rev === synced.rev ? null : synced, notModified: rev === synced.rev, ...(updated ? { takes: OP_KINDS } : {}) }),
    send: async (_pair, ops) => {
      if (!updated && ops.some((op) => op.op === 'notes')) throw new OpsRejected('invalid operations')
      taken.push(...ops)
      return { ...ackOf(synced, 0), rev: synced.rev }
    },
  })

  it('keeps the pair and the note after the syncs of a day and however often it is asked, and lets it go once the updated hub has the note', async () => {
    const store = fake()
    const older: ProgressOp[] = []
    let state = applyLocalChange({ progress: synced, outbox: [] }, noted(), newId)
    await persistPair(store, null, state)
    for (let pass = 0; pass < 3; pass += 1) {
      const result = await runSync(state, hub(older, false), newId, NOW)
      await persistPair(store, state, result.state)
      state = result.state
    }
    expect(await leavePair(store, 'en-it', hub(older, false), newId, NOW, 'UTC')).toBe(false)
    expect(await leavePair(store, 'en-it', hub(older, false), newId, NOW, 'UTC')).toBe(false)
    expect((await loadPair(store, 'en-it', NOW, 'UTC', newId)).state.progress.notes['w1']?.text).toBe('come il cane di Anna')
    expect(older).toEqual([])
    const current: ProgressOp[] = []
    expect(await leavePair(store, 'en-it', hub(current, true), newId, NOW, 'UTC')).toBe(true)
    expect(current.flatMap((op) => (op.op === 'notes' ? Object.values(op.notes).map((note) => note.text) : []))).toEqual(['come il cane di Anna'])
    expect([...store.data.keys()].filter((k) => k.startsWith('p3:en-it'))).toEqual([])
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

describe('a save that fails half way', () => {
  const edited = (): { first: SyncState; next: SyncState } => {
    const first = stateOf(words(100))
    const next = applyLocalChange(first, reviewWord(first.progress, 'word-7', RATING.good, new Date('2026-03-11T08:00:00.000Z'), 'UTC'), newId)
    return { first, next }
  }

  it('a queue that cannot be written raises the dirty flag and the shards and head still land', async () => {
    const store = fake()
    const { first, next } = edited()
    await persistPair(store, null, first)
    store.failWhen = (key) => key === keysOf('en-it').outbox
    const result = await persistPair(store, first, next)
    expect(result.failed).toEqual([keysOf('en-it').outbox])
    expect(result.dirty).toBe(true)
    expect(store.data.has(keysOf('en-it').dirty)).toBe(true)
    store.failWhen = () => false
    const loaded = await loadPair(store, 'en-it', NOW, 'UTC', newId)
    expect(loaded.state.dirty).toBe(true)
    expect(loaded.state.progress.cards['word-7']?.reps).toBe(1)
  })

  it('stops when neither the queue nor the flag can be written, and writes nothing else', async () => {
    const store = fake()
    const { first, next } = edited()
    await persistPair(store, null, first)
    store.log.length = 0
    store.failWhen = (key) => key === keysOf('en-it').outbox || key === keysOf('en-it').dirty
    const result = await persistPair(store, first, next)
    expect(result.dirty).toBe(false)
    expect(store.log).toEqual([])
  })

  it('a failed shard never lets the head through', async () => {
    const store = fake()
    const { first, next } = edited()
    await persistPair(store, null, first)
    store.log.length = 0
    store.failWhen = (key) => key.includes(':c')
    const result = await persistPair(store, first, next)
    expect(result.failed.length).toBeGreaterThan(0)
    expect(store.log).not.toContain(`set ${keysOf('en-it').head}`)
  })

  it('the flag is removed once a later save wrote everything and the state is clean', async () => {
    const store = fake()
    const { first, next } = edited()
    await persistPair(store, null, first)
    store.failWhen = (key) => key === keysOf('en-it').outbox
    await persistPair(store, first, next)
    store.failWhen = () => false
    const result = await persistPair(store, null, next)
    expect(result.dirty).toBe(false)
    expect(store.data.has(keysOf('en-it').dirty)).toBe(false)
  })

  it('migration with a failing shard never writes the head, so the old key is still the one read', async () => {
    const store = fake({ 'state:en-it': serialiseState(stateOf(finishLesson(words(30), 'l1', 0.8, NOW, 'UTC'))) })
    const loaded = await loadPair(store, 'en-it', NOW, 'UTC', newId)
    store.failWhen = (key) => key.includes(':l') || key.includes(':c')
    expect(await migrateLegacy(store, 'en-it', loaded, () => undefined)).toBe(false)
    expect(store.data.has(keysOf('en-it').head)).toBe(false)
    store.failWhen = () => false
    const again = await loadPair(store, 'en-it', NOW, 'UTC', newId)
    expect(again.migrate).toBe(true)
    expect(Object.keys(again.state.progress.cards)).toHaveLength(30)
  })
})

describe('leaving a pair with a dubious queue', () => {
  const base = async (store: Fake): Promise<void> => {
    await persistPair(store, null, stateOf(words(20)))
    store.log.length = 0
  }
  const ok = (send: SyncPort['send']): SyncPort => ({ fetch: async () => ({ progress: null, notModified: false }), send })

  it('keeps the pair when the hub refused a batch, and the data stays', async () => {
    const store = fake()
    await base(store)
    const refusing = ok(async () => { throw new OpsRejected('malformed') })
    expect(await leavePair(store, 'en-it', refusing, newId, NOW, 'UTC')).toBe(false)
    expect(store.data.has(keysOf('en-it').head)).toBe(true)
    expect(store.log.filter((l) => l.startsWith('remove'))).toEqual([])
  })

  it('a dirty flag with an empty queue still sends what the hub lacks before the pair leaves', async () => {
    const store = fake()
    await persistPair(store, null, { ...stateOf(words(20)), outbox: [] })
    store.data.set(keysOf('en-it').dirty, '1')
    let sent = 0
    const taking = ok(async (_pair, ops) => { sent += ops.length; return ackOf(emptyProgress('en-it', NOW), ops.length) })
    expect(await leavePair(store, 'en-it', taking, newId, NOW, 'UTC')).toBe(true)
    expect(sent).toBeGreaterThan(0)
  })

  it('a hub answering 5xx keeps the pair and everything in it', async () => {
    const store = fake()
    await base(store)
    const failing = ok(async () => { throw new Error('hub answered 503') })
    expect(await leavePair(store, 'en-it', failing, newId, NOW, 'UTC')).toBe(false)
    expect(store.log.filter((l) => l.startsWith('remove'))).toEqual([])
    expect(Object.keys((await loadPair(store, 'en-it', NOW, 'UTC', newId)).state.progress.cards)).toHaveLength(20)
  })

  /** A hub that refuses any batch holding a lesson record, and takes the rest. */
  const refusesLessons = (taken: ProgressOp[]): SyncPort =>
    ok(async (_pair, ops) => {
      if (ops.some((op) => op.op === 'lesson')) throw new OpsRejected('lesson record malformed')
      taken.push(...ops)
      return ackOf(emptyProgress('en-it', NOW), ops.length)
    })

  it('one operation refused for good is dropped alone, the rest reach the hub, and the pair stays because that change never did', async () => {
    const store = fake()
    await persistPair(store, null, stateOf(finishLesson(words(20), 'l1', 0.9, NOW, 'UTC')))
    store.log.length = 0
    const taken: ProgressOp[] = []
    expect(await leavePair(store, 'en-it', refusesLessons(taken), newId, NOW, 'UTC')).toBe(false)
    expect(taken.flatMap((op) => (op.op === 'cards' ? Object.keys(op.cards) : []))).toHaveLength(20)
    expect(store.data.has(keysOf('en-it').head)).toBe(true)
    // the flag is clear afterwards: the next sync is not a full refetch and resend
    expect(store.data.has(keysOf('en-it').dirty)).toBe(false)
  })

  it('the pair leaves once the hub has taken everything, with no operation refused', async () => {
    const store = fake()
    await persistPair(store, null, stateOf(words(20)))
    const taken: ProgressOp[] = []
    expect(await leavePair(store, 'en-it', refusesLessons(taken), newId, NOW, 'UTC')).toBe(true)
    expect([...store.data.keys()].filter((k) => k.startsWith('p3:en-it'))).toEqual([])
  })
})

describe('keys left behind by a crash between the head and the removal', () => {
  const left = async (): Promise<Fake> => {
    const store = fake({ 'state:en-it': 'x', 'progress:en-it': 'y', 'outbox:en-it': 'z' })
    await persistPair(store, null, stateOf(words(10)))
    return store
  }

  it('removes the earlier layout keys when the head is valid', async () => {
    const store = await left()
    const loaded = await loadPair(store, 'en-it', NOW, 'UTC', newId)
    expect(loaded.headValid).toBe(true)
    await cleanOrphans(store, 'en-it', loaded)
    for (const key of legacyKeysOf('en-it')) expect(store.data.has(key)).toBe(false)
  })

  it('keeps them when the head cannot be read, because they are then the only copy', async () => {
    const store = fake({ 'state:en-it': serialiseState(stateOf(words(10))) })
    store.data.set(keysOf('en-it').head, '{not json')
    const loaded = await loadPair(store, 'en-it', NOW, 'UTC', newId)
    expect(loaded.headValid).toBe(false)
    await cleanOrphans(store, 'en-it', loaded)
    expect(store.data.has('state:en-it')).toBe(true)
  })
})
