import { describe, expect, it } from 'vitest'
import { NewerDocument, ProgressStore, SHARDS_COLLECTION, TooManyIds, type StoreDoor } from '../progress-store.js'
import { memoryDoor } from './memory-door.js'
import { addDictionaryWord, addWords, emptyProgress, setReminder, reviewWord, DEFAULT_REMINDER, type Progress, writeNote } from '../../shared/progress.js'
import { diffOps, type ProgressOp } from '../../shared/progress-ops.js'
import { RATING } from '../../shared/fsrs.js'
import { placeInStory, readStoryChapter } from '../../shared/story-progress.js'
import { finishLesson } from '../../shared/__tests__/fixtures.js'

const NOW = new Date('2026-03-10T08:00:00.000Z')
/** The hub's clock is a few days past the phones' work, so no spec day is "in the future". */
const HUB_NOW = new Date('2026-03-15T08:00:00.000Z')
const clock = (): Date => HUB_NOW

let counter = 0
const newId = (): string => `op${(counter += 1)}`
/** The operations a device would send to take an empty hub document to `to`. */
const opsFor = (to: Progress): ProgressOp[] => diffOps(emptyProgress(to.pair, NOW), to, newId)
const remindOn = { ...DEFAULT_REMINDER, enabled: true }

async function fresh(): Promise<{ door: ReturnType<typeof memoryDoor>; store: ProgressStore; damaged: string[] }> {
  const door = memoryDoor()
  const damaged: string[] = []
  const store = new ProgressStore(door, clock, (userId, pair, parts) => damaged.push(`${userId}/${pair}: ${parts}`))
  await store.init()
  return { door, store, damaged }
}

describe('ProgressStore choice of pair', () => {
  it('keeps the pair a learner chose, apart per learner, replaced by the next choice and gone with the learner', async () => {
    const { store } = await fresh()
    expect(await store.getChoice('u1')).toBeNull()
    await store.setChoice('u1', 'it-de')
    await store.setChoice('u2', 'en-it')
    expect(await store.getChoice('u1')).toBe('it-de')
    await store.setChoice('u1', 'en-it')
    expect(await store.getChoice('u1')).toBe('en-it')
    await store.deleteUser('u1')
    expect(await store.getChoice('u1')).toBeNull()
    expect(await store.getChoice('u2')).toBe('en-it')
  })
})

describe('ProgressStore', () => {
  it('declares its collections under the addon name', async () => {
    const door = memoryDoor()
    await new ProgressStore(door).init()
    expect(door.declared).toEqual(['language-practice:progress', 'language-practice:progress-shards', 'language-practice:reminder-days', 'language-practice:progress-damaged', 'language-practice:pair-choice', 'language-practice:reminder-raised', 'language-practice:reminder-postponed'])
  })

  it('never keys a collection on one column: the engine would store its own row id there instead of the person', async () => {
    const keys: Record<string, readonly string[]> = {}
    const door = memoryDoor()
    await new ProgressStore({ ...door, declare: async (declaration) => { keys[declaration.collection] = declaration.primaryKey } }).init()
    expect(Object.keys(keys).length).toBeGreaterThan(0)
    for (const [collection, key] of Object.entries(keys)) expect(key.length, collection).toBeGreaterThan(1)
  })

  it('returns null for a user with no progress, and what operations built for one that has', async () => {
    const { store } = await fresh()
    expect(await store.get('u1', 'en-it')).toBeNull()
    await store.apply('u1', 'en-it', opsFor(finishLesson(emptyProgress('en-it', NOW), 'l1', 0.9, NOW, 'UTC')))
    const got = await store.get('u1', 'en-it')
    expect(got?.completed['l1']?.best).toBe(0.9)
    expect(got?.days).toEqual(['2026-03-10'])
    expect(got?.rev).toBe(1)
  })

  it('keeps the place in a story, and the chapters two devices read of it', async () => {
    const { store } = await fresh()
    const phone = readStoryChapter(emptyProgress('it-de', NOW), 'der-brief', 'eins', 'zwei', NOW)
    const tablet = placeInStory(emptyProgress('it-de', NOW), 'der-brief', { chapter: 'drei', paragraph: 4 }, new Date(NOW.getTime() + 1000))
    await store.apply('u1', 'it-de', opsFor(phone))
    await store.apply('u1', 'it-de', opsFor(tablet))
    expect((await store.get('u1', 'it-de'))?.stories['der-brief']).toMatchObject({ read: ['eins'], chapter: 'drei', paragraph: 4 })
  })

  it('keeps each user apart', async () => {
    const { store } = await fresh()
    await store.apply('u1', 'en-it', opsFor(finishLesson(emptyProgress('en-it', NOW), 'l1', 0.9, NOW, 'UTC')))
    expect(await store.get('u2', 'en-it')).toBeNull()
  })

  it('merges operations from two devices instead of overwriting', async () => {
    const { store } = await fresh()
    const base = addWords(emptyProgress('en-it', NOW), [{ id: 'w1' }, { id: 'w2' }], NOW)
    await store.apply('u1', 'en-it', opsFor(reviewWord(base, 'w1', RATING.good, NOW, 'UTC')))
    // The phone was offline, never saw that review, and sends its own work later.
    const phone = finishLesson(emptyProgress('en-it', NOW), 'l9', 0.8, new Date('2026-03-11T08:00:00.000Z'), 'UTC')
    await store.apply('u1', 'en-it', opsFor(phone))
    const got = await store.get('u1', 'en-it')
    expect(got?.cards['w1']?.reps).toBe(1)
    expect(got?.completed['l9']?.best).toBe(0.8)
    expect(got?.days).toEqual(['2026-03-10', '2026-03-11'])
  })

  it('applies a retried batch once: the same operations change nothing and the revisions do not move', async () => {
    const { store } = await fresh()
    const ops = opsFor(setReminder(finishLesson(emptyProgress('en-it', NOW), 'l1', 1, NOW, 'UTC'), remindOn, NOW))
    const first = await store.apply('u1', 'en-it', ops)
    const second = await store.apply('u1', 'en-it', ops)
    expect(first.applied).toBe(ops.length)
    expect(second.applied).toBe(0)
    expect(second.rev).toBe(first.rev)
    expect(second.settings.settingsRev).toBe(1)
  })

  it('counts settings changes in the order they arrive, whatever clock the phone has', async () => {
    const { store } = await fresh()
    const settings = (id: string, level: 'A1' | 'A2', basedOn: number): ProgressOp => ({ op: 'settings', id, basedOn, level })
    await store.apply('u1', 'en-it', [settings('late-phone', 'A1', 0)])
    const ack = await store.apply('u1', 'en-it', [settings('early-phone', 'A2', 1)])
    expect(ack.settings).toMatchObject({ level: 'A2', settingsRev: 2 })
  })

  it('a row with an unreadable part is salvaged and its raw copy kept, never overwritten by an empty document', async () => {
    const { door, store, damaged } = await fresh()
    const raw = {
      pair: 'en-it',
      level: 'A1',
      completed: { l1: { score: 0.7, at: '2026-03-01T08:00:00.000Z' } },
      cards: { w1: { due: '2026-03-02T08:00:00.000Z', stability: 2, difficulty: 5, reps: 1, lapses: 0, lastReview: '2026-03-01T08:00:00.000Z', state: 'review' }, w2: { due: 7 } },
      streak: { count: 1, lastDay: '2026-03-09' },
      reminder: { nonsense: true },
      updatedAt: '2026-03-09T08:00:00.000Z',
    }
    door.rows.push({ userId: 'u1', pair: 'en-it', state: raw, reminderEnabled: false, updatedAt: 'x' })
    await store.init() // the one-time move runs at start
    expect((await store.get('u1', 'en-it'))?.cards['w1']?.reps).toBe(1)
    await store.apply('u1', 'en-it', [{ op: 'days', id: 'a', days: ['2026-03-10'] }])
    const got = await store.get('u1', 'en-it')
    expect(got?.completed['l1']?.best).toBe(0.7)
    expect(Object.keys(got?.cards ?? {})).toEqual(['w1'])
    expect(got?.days).toEqual(['2026-03-09', '2026-03-10'])
    const kept = door.rows.filter((r) => typeof r['fingerprint'] === 'string')
    expect(kept).toHaveLength(1)
    expect(kept[0]?.['raw']).toEqual(raw)
    expect(damaged[0]).toContain('cards (1)')
  })

  it('a row that cannot be read at all is kept raw and the learner starts from an empty document', async () => {
    const { door, store } = await fresh()
    door.rows.push({ userId: 'u1', pair: 'en-it', state: 'garbage', reminderEnabled: false, updatedAt: 'x' })
    await store.init() // the one-time move runs at start
    expect(await store.get('u1', 'en-it')).toBeNull()
    await store.apply('u1', 'en-it', [{ op: 'days', id: 'a', days: ['2026-03-10'] }])
    expect(door.rows.find((r) => typeof r['fingerprint'] === 'string')?.['raw']).toBe('garbage')
    expect((await store.get('u1', 'en-it'))?.days).toEqual(['2026-03-10'])
  })

  it('a whole v1 row keeps one raw copy before it is rewritten as v2, and only one', async () => {
    const { door, store } = await fresh()
    const v1 = { pair: 'en-it', level: 'A1', completed: { l1: { score: 0.7, at: '2026-03-01T08:00:00.000Z' } }, cards: {}, streak: { count: 1, lastDay: '2026-03-09' }, updatedAt: '2026-03-09T08:00:00.000Z' }
    door.rows.push({ userId: 'u1', pair: 'en-it', state: v1, reminderEnabled: false, updatedAt: 'x' })
    await store.init() // the one-time move runs at start
    await store.apply('u1', 'en-it', [{ op: 'days', id: 'a', days: ['2026-03-10'] }])
    await store.apply('u1', 'en-it', [{ op: 'days', id: 'b', days: ['2026-03-11'] }])
    const kept = door.rows.filter((r) => typeof r['fingerprint'] === 'string')
    expect(kept).toHaveLength(1)
    expect(kept[0]?.['raw']).toEqual(v1)
  })

  it('a document written by a newer app is refused, never read as ours and never written over', async () => {
    const { door, store } = await fresh()
    const newer = { ...emptyProgress('en-it', NOW), schemaVersion: 3, fresh: { shards: 2 }, appliedIds: [] }
    door.rows.push({ userId: 'u1', pair: 'en-it', state: newer, reminderEnabled: false, updatedAt: 'x' })
    await store.init() // the one-time move runs at start
    const before = JSON.stringify(door.rows)
    await expect(store.apply('u1', 'en-it', [{ op: 'days', id: 'a', days: ['2026-03-10'] }])).rejects.toBeInstanceOf(NewerDocument)
    await expect(store.get('u1', 'en-it')).rejects.toBeInstanceOf(NewerDocument)
    expect(JSON.stringify(door.rows)).toBe(before)
  })

  it('a whole row is not copied to the damaged collection', async () => {
    const { door, store } = await fresh()
    await store.apply('u1', 'en-it', [{ op: 'days', id: 'a', days: ['2026-03-10'] }])
    await store.apply('u1', 'en-it', [{ op: 'days', id: 'b', days: ['2026-03-11'] }])
    expect(door.rows.filter((r) => typeof r['fingerprint'] === 'string')).toHaveLength(0)
  })

  it('a 5,000-card document stays syncable: the upload is batched under the cap and one more review is a tiny request', async () => {
    const { store } = await fresh()
    const words = Array.from({ length: 5000 }, (_, i) => ({ id: `word-${i}` }))
    const big = addWords(emptyProgress('en-it', NOW), words, NOW)
    const ops = opsFor(big)
    for (const op of ops) expect(JSON.stringify({ ops: [op] }).length).toBeLessThan(200 * 1024)
    await store.apply('u1', 'en-it', ops)
    const review = diffOps(big, reviewWord(big, 'word-42', RATING.good, new Date('2026-03-11T08:00:00.000Z'), 'UTC'), newId).filter((op) => op.op === 'cards')
    expect(JSON.stringify({ ops: review }).length).toBeLessThan(2 * 1024) // the old whole-document PUT was over 600 KB here
    await store.apply('u1', 'en-it', review)
    const got = await store.get('u1', 'en-it')
    expect(Object.keys(got?.cards ?? {})).toHaveLength(5000)
    expect(got?.cards['word-42']?.reps).toBe(1)
  })

  it('lists only the learners with reminders on, with the last day one was sent', async () => {
    const { store } = await fresh()
    await store.apply('on', 'en-it', [{ op: 'settings', id: 's1', basedOn: 0, reminder: remindOn }])
    await store.apply('off', 'en-it', [{ op: 'days', id: 'd1', days: ['2026-03-10'] }])
    const before = await store.reminderCandidates()
    expect(before.map((c) => c.userId)).toEqual(['on'])
    expect(before[0]?.lastReminderDay).toBeNull()
    await store.markReminded('on', '2026-03-10')
    expect((await store.reminderCandidates())[0]?.lastReminderDay).toBe('2026-03-10')
  })

  it('marking a day never rewrites the progress row, and a later change keeps the day', async () => {
    const { door, store } = await fresh()
    await store.apply('on', 'en-it', [{ op: 'settings', id: 's1', basedOn: 0, reminder: remindOn }])
    const progressRow = JSON.stringify(door.rows.filter((r) => r['pair'] === 'en-it'))
    await store.markReminded('on', '2026-03-10')
    expect(JSON.stringify(door.rows.filter((r) => r['pair'] === 'en-it'))).toBe(progressRow)
    await store.apply('on', 'en-it', [{ op: 'days', id: 'd1', days: ['2026-03-10'] }])
    expect((await store.reminderCandidates())[0]?.lastReminderDay).toBe('2026-03-10')
  })

  it('one day per learner: every pair of the learner shows it', async () => {
    const { store } = await fresh()
    await store.apply('u', 'en-it', [{ op: 'settings', id: 's1', basedOn: 0, reminder: remindOn }])
    await store.apply('u', 'de-it', [{ op: 'settings', id: 's2', basedOn: 0, reminder: remindOn }])
    await store.markReminded('u', '2026-03-10')
    expect((await store.reminderCandidates()).map((c) => c.lastReminderDay)).toEqual(['2026-03-10', '2026-03-10'])
  })

  it('deleting a user removes the progress, the reminded day and any kept raw copy', async () => {
    const { door, store } = await fresh()
    door.rows.push({ userId: 'u1', pair: 'en-it', state: 'garbage', reminderEnabled: false, updatedAt: 'x' })
    await store.init() // the one-time move runs at start
    await store.apply('u1', 'en-it', [{ op: 'days', id: 'a', days: ['2026-03-10'] }])
    await store.apply('u2', 'en-it', [{ op: 'days', id: 'a', days: ['2026-03-10'] }])
    await store.markReminded('u1', '2026-03-10')
    expect(await store.deleteUser('u1')).toBeGreaterThan(0)
    expect(new Set(door.rows.map((r) => r['userId']))).toEqual(new Set(['u2']))
  })
})

describe('ProgressStore: shards per person', () => {
  const rowsOf = (door: ReturnType<typeof memoryDoor>, userId: string): Record<string, unknown>[] => door.rows.filter((r) => r['userId'] === userId && typeof r['shard'] === 'string')

  it('one answer rewrites the head and one card shard, not the whole document', async () => {
    const { door, store } = await fresh()
    const words = Array.from({ length: 200 }, (_, i) => ({ id: `word-${i}` }))
    const big = addWords(emptyProgress('en-it', NOW), words, NOW)
    await store.apply('u1', 'en-it', opsFor(big))
    const before = new Map(rowsOf(door, 'u1').map((r) => [r['shard'], r['value']]))
    expect(before.size).toBeGreaterThan(20)
    const review = diffOps(big, reviewWord(big, 'word-42', RATING.good, new Date('2026-03-11T08:00:00.000Z'), 'UTC'), newId)
    await store.apply('u1', 'en-it', review)
    const changed = rowsOf(door, 'u1').filter((r) => before.get(r['shard']) !== r['value']).map((r) => String(r['shard']))
    expect(changed.filter((n) => n.startsWith('c'))).toHaveLength(1)
    expect(changed.every((n) => n === 'head' || n === 'applied' || n.startsWith('c'))).toBe(true)
  })

  it('a person never reads another person\'s shard, even for the same pair', async () => {
    const { door, store } = await fresh()
    await store.apply('alice', 'en-it', opsFor(addWords(emptyProgress('en-it', NOW), [{ id: 'secret-word' }], NOW)))
    await store.apply('bob', 'en-it', [{ op: 'days', id: 'b1', days: ['2026-03-10'] }])
    const bob = await store.get('bob', 'en-it')
    expect(Object.keys(bob?.cards ?? {})).toEqual([])
    expect(JSON.stringify(bob)).not.toContain('secret-word')
    expect(rowsOf(door, 'alice').length).toBeGreaterThan(0)
    expect(await store.get('carol', 'en-it')).toBeNull()
    await store.deleteUser('bob')
    expect((await store.get('alice', 'en-it'))?.cards['secret-word']).toBeDefined()
  })

  it('moves an old one-row document once: shards written, then the old row removed, the raw copy of a v1 kept', async () => {
    const door = memoryDoor()
    const v1 = { pair: 'en-it', level: 'A1', completed: {}, cards: { w1: { due: '2026-03-02T08:00:00.000Z', stability: 2, difficulty: 5, reps: 1, lapses: 0, lastReview: '2026-03-01T08:00:00.000Z', state: 'review' } }, streak: { count: 1, lastDay: '2026-03-09' }, updatedAt: '2026-03-09T08:00:00.000Z' }
    door.rows.push({ userId: 'u1', pair: 'en-it', state: v1, reminderEnabled: false, updatedAt: 'x' })
    const store = new ProgressStore(door, clock)
    await store.init()
    expect(door.rows.some((r) => typeof r['state'] !== 'undefined')).toBe(false)
    expect((await store.get('u1', 'en-it'))?.cards['w1']?.reps).toBe(1)
    expect(door.rows.filter((r) => typeof r['fingerprint'] === 'string')).toHaveLength(1)
    await store.init()
    expect(door.rows.filter((r) => typeof r['fingerprint'] === 'string')).toHaveLength(1)
  })

  it('keeps the old row when writing the shards failed', async () => {
    const door = memoryDoor()
    door.rows.push({ userId: 'u1', pair: 'en-it', state: { ...emptyProgress('en-it', NOW), appliedIds: [] }, reminderEnabled: false, updatedAt: 'x' })
    const failing = { ...door, upsert: async (collection: string, conflict: readonly string[], rows: readonly Record<string, unknown>[]) => { if (collection === 'language-practice:progress-shards') throw new Error('disk full'); return door.upsert(collection, conflict, rows) } }
    await expect(new ProgressStore(failing, clock).init()).rejects.toThrow('disk full')
    expect(door.rows.filter((r) => typeof r['state'] !== 'undefined')).toHaveLength(1)
  })

  it('leaves an old row written by a newer app untouched at the move', async () => {
    const door = memoryDoor()
    door.rows.push({ userId: 'u1', pair: 'en-it', state: { ...emptyProgress('en-it', NOW), schemaVersion: 3, appliedIds: [] }, reminderEnabled: false, updatedAt: 'x' })
    await new ProgressStore(door, clock).init()
    expect(door.rows.filter((r) => typeof r['state'] !== 'undefined')).toHaveLength(1)
  })
})

/** A door that records the order of the writes to the shard rows and can refuse the head row. */
function watched(door: ReturnType<typeof memoryDoor>, refuseHead: { on: boolean }): { door: StoreDoor; order: string[] } {
  const order: string[] = []
  return {
    order,
    door: {
      ...door,
      upsert: async (collection, conflict, rows) => {
        if (collection === SHARDS_COLLECTION) {
          const names = rows.map((r) => String(r['shard']))
          if (refuseHead.on && names.includes('head')) throw new Error('disk full')
          order.push(...names)
        }
        return door.upsert(collection, conflict, rows)
      },
    },
  }
}

describe('the hub writes the head last', () => {
  it('shards first, then the head, then the applied ids', async () => {
    const door = memoryDoor()
    const seen = watched(door, { on: false })
    const store = new ProgressStore(seen.door, clock)
    await store.init()
    await store.apply('u1', 'en-it', opsFor(finishLesson(addWords(emptyProgress('en-it', NOW), [{ id: 'a' }, { id: 'b' }], NOW), 'l1', 0.9, NOW, 'UTC')))
    expect(seen.order.at(-1)).toBe('applied')
    expect(seen.order.at(-2)).toBe('head')
    expect(seen.order.indexOf('head')).toBeGreaterThan(0)
  })

  it('a head that cannot be written leaves the earlier document, and the same batch is applied again on retry', async () => {
    const door = memoryDoor()
    const refuse = { on: false }
    const store = new ProgressStore(watched(door, refuse).door, clock)
    await store.init()
    await store.apply('u1', 'en-it', [{ op: 'days', id: 'a', days: ['2026-03-09'] }])
    refuse.on = true
    const batch: ProgressOp[] = [{ op: 'days', id: 'b', days: ['2026-03-10'] }]
    await expect(store.apply('u1', 'en-it', batch)).rejects.toThrow('disk full')
    expect((await store.get('u1', 'en-it'))?.days).toEqual(['2026-03-09'])
    refuse.on = false
    await store.apply('u1', 'en-it', batch)
    expect((await store.get('u1', 'en-it'))?.days).toEqual(['2026-03-09', '2026-03-10'])
  })

  it('a move whose head cannot be written leaves the old row, and the next start finishes it', async () => {
    const door = memoryDoor()
    const v2 = addWords(emptyProgress('en-it', NOW), [{ id: 'a' }], NOW)
    door.rows.push({ userId: 'u1', pair: 'en-it', state: { ...v2, appliedIds: [] }, reminderEnabled: false, updatedAt: 'x' })
    const refuse = { on: true }
    await expect(new ProgressStore(watched(door, refuse).door, clock).init()).rejects.toThrow('disk full')
    expect(door.rows.some((r) => r['shard'] === 'head')).toBe(false)
    expect(door.rows.some((r) => typeof r['state'] !== 'undefined')).toBe(true)
    refuse.on = false
    const store = new ProgressStore(watched(door, refuse).door, clock)
    await store.init()
    expect(Object.keys((await store.get('u1', 'en-it'))?.cards ?? {})).toEqual(['a'])
  })
})

describe('a shard that is not whole', () => {
  it('keeps one raw copy, then a working shard replaces it, so later batches add no copy', async () => {
    const { door, store } = await fresh()
    const words = Array.from({ length: 40 }, (_, i) => ({ id: `w${i}` }))
    await store.apply('u1', 'en-it', opsFor(addWords(emptyProgress('en-it', NOW), words, NOW)))
    const shard = door.rows.find((r) => typeof r['shard'] === 'string' && String(r['shard']).startsWith('c'))
    expect(shard).toBeDefined()
    if (shard === undefined) return
    shard['value'] = 'garbage'
    await store.apply('u1', 'en-it', [{ op: 'days', id: 'a', days: ['2026-03-10'] }])
    await store.apply('u1', 'en-it', [{ op: 'days', id: 'b', days: ['2026-03-11'] }])
    await store.apply('u1', 'en-it', [{ op: 'days', id: 'c', days: ['2026-03-12'] }])
    expect(door.rows.filter((r) => typeof r['fingerprint'] === 'string')).toHaveLength(1)
    expect(door.rows.find((r) => r['shard'] === shard['shard'])?.['value']).not.toBe('garbage')
  })
})

describe('the move of a long old collection', () => {
  it('moves more rows than one answer holds, past a row that has to stay', async () => {
    const door = memoryDoor()
    door.rows.push({ userId: 'newer', pair: 'en-it', state: { ...emptyProgress('en-it', NOW), schemaVersion: 3, appliedIds: [] }, reminderEnabled: false, updatedAt: 'x' })
    for (let i = 0; i < 1200; i++) door.rows.push({ userId: `u${i}`, pair: 'en-it', state: { ...emptyProgress('en-it', NOW), appliedIds: [] }, reminderEnabled: false, updatedAt: 'x' })
    // the real store caps one answer; this door answers at most 300 rows
    const capped: StoreDoor = { ...door, query: async (collection, where, page) => door.query(collection, where, { limit: Math.min(page?.limit ?? 300, 300), offset: page?.offset ?? 0 }) }
    await new ProgressStore(capped, clock).init()
    expect(door.rows.filter((r) => typeof r['state'] !== 'undefined')).toHaveLength(1)
    expect(door.rows.filter((r) => r['shard'] === 'head')).toHaveLength(1200)
  })
})

describe('a learner past any course', () => {
  it('is refused with the reason, and nothing is written', async () => {
    const door = memoryDoor()
    const store = new ProgressStore(door, clock, () => undefined, { cards: 50, lessons: 3 })
    await store.init()
    const tooMany = addWords(emptyProgress('en-it', NOW), Array.from({ length: 51 }, (_, i) => ({ id: `w${i}` })), NOW)
    await expect(store.apply('u1', 'en-it', opsFor(tooMany))).rejects.toThrow(/too many cards: 51 is past 50/)
    await expect(store.apply('u1', 'en-it', opsFor(tooMany))).rejects.toBeInstanceOf(TooManyIds)
    let lessons = emptyProgress('en-it', NOW)
    for (const id of ['l1', 'l2', 'l3', 'l4']) lessons = finishLesson(lessons, id, 0.9, NOW, 'UTC')
    await expect(store.apply('u1', 'en-it', opsFor(lessons))).rejects.toThrow(/too many lessons/)
    expect(door.rows.filter((r) => r['userId'] === 'u1')).toEqual([])
  })
})

describe('ProgressStore and dictionary words in review', () => {
  it('keeps a dictionary word and its card across a reload, in a stored value of its own', async () => {
    const { door, store } = await fresh()
    const added = addDictionaryWord(addWords(emptyProgress('it-de', NOW), [{ id: 'hund:recognise' }], NOW), 'wd.de.fahren.0000001', { term: 'fahren', meaning: 'andare, guidare', pos: 'verb' }, NOW)
    if (!added.ok) throw new Error(added.reason)
    await store.apply('u1', 'it-de', opsFor(added.progress))
    const read = await store.get('u1', 'it-de')
    expect(read?.words).toEqual(added.progress.words)
    expect(Object.keys(read?.cards ?? {}).toSorted()).toEqual(['hund:recognise', 'wd.de.fahren.0000001:recognise'])
    const shards = (await door.query(SHARDS_COLLECTION, { userId: 'u1', pair: 'it-de' })).map((row) => String(row['shard']))
    expect(shards).toContain('w')
  })

  it('a learner with no dictionary word has no such value', async () => {
    const { door, store } = await fresh()
    await store.apply('u1', 'it-de', opsFor(addWords(emptyProgress('it-de', NOW), [{ id: 'hund:recognise' }], NOW)))
    const shards = (await door.query(SHARDS_COLLECTION, { userId: 'u1', pair: 'it-de' })).map((row) => String(row['shard']))
    expect(shards).not.toContain('w')
    expect((await store.get('u1', 'it-de'))?.words).toEqual({})
  })
})

describe('ProgressStore and the notes on the cards', () => {
  it('keeps a note across a reload, in a stored value of its own that no other learner reads', async () => {
    const { door, store } = await fresh()
    const noted = writeNote(emptyProgress('it-de', NOW), 'hund', 'come hound', NOW)
    if (noted === null) throw new Error('no room')
    await store.apply('u1', 'it-de', opsFor(noted))
    expect((await store.get('u1', 'it-de'))?.notes).toEqual(noted.notes)
    expect(await store.get('u2', 'it-de')).toBeNull()
    const shards = (await door.query(SHARDS_COLLECTION, { userId: 'u1', pair: 'it-de' })).map((row) => String(row['shard']))
    expect(shards).toContain('n')
  })
})
