import { describe, expect, it } from 'vitest'
import { loadState, serialiseState } from '../local-state.js'
import { ProgressStore } from '../../hub/progress-store.js'
import { memoryDoor } from '../../hub/__tests__/memory-door.js'
import { addWords, emptyProgress } from '../progress.js'
import { runSync, type SyncPort, type SyncState } from '../sync.js'
import { finishLesson } from './fixtures.js'

const NOW = new Date('2026-03-10T08:00:00.000Z')
let counter = 0
const newId = (): string => `op${(counter += 1)}`
const none = { state: null, legacyProgress: null, legacyOutbox: null }
const v1 = (extra: Record<string, unknown>): string =>
  JSON.stringify({ pair: 'en-it', level: null, completed: {}, cards: {}, streak: { count: 0, lastDay: null }, updatedAt: '2026-03-09T08:00:00.000Z', ...extra })

describe('the phone state is one value', () => {
  it('nothing stored is a fresh, empty state', () => {
    const loaded = loadState('en-it', none, NOW, 'Europe/Rome', newId)
    expect(loaded.fresh).toBe(true)
    expect(loaded.state.outbox).toEqual([])
  })

  it('progress and queue come back together from the one value', () => {
    const progress = addWords(emptyProgress('en-it', NOW), [{ id: 'w1' }], NOW)
    const outbox = [{ op: 'days' as const, id: 'a', days: ['2026-03-10'] }]
    const loaded = loadState('en-it', { ...none, state: serialiseState({ progress, outbox }) }, NOW, 'UTC', newId)
    expect(loaded.state.progress).toEqual(progress)
    expect(loaded.state.outbox).toEqual(outbox)
    expect(loaded.keepRaw).toBeNull()
  })

  it('reads the two keys of the previous version once, when the single value is absent', () => {
    const progress = addWords(emptyProgress('en-it', NOW), [{ id: 'w1' }], NOW)
    const outbox = [{ op: 'days', id: 'a', days: ['2026-03-10'] }]
    const loaded = loadState('en-it', { state: null, legacyProgress: JSON.stringify(progress), legacyOutbox: JSON.stringify(outbox) }, NOW, 'UTC', newId)
    expect(loaded.state.progress.cards['w1']).toBeDefined()
    expect(loaded.state.outbox).toHaveLength(1)
  })

  it('an unreadable queue forces the next sync to compare the whole document (revision 0)', () => {
    const progress = { ...emptyProgress('en-it', NOW), rev: 7 }
    const loaded = loadState('en-it', { ...none, state: JSON.stringify({ progress, outbox: 'garbage' }) }, NOW, 'UTC', newId)
    expect(loaded.state.progress.rev).toBe(0)
    const intact = loadState('en-it', { ...none, state: serialiseState({ progress, outbox: [] }) }, NOW, 'UTC', newId)
    expect(intact.state.progress.rev).toBe(7)
  })

  it('a lost queue is rebuilt by the diff against the hub document: nothing the phone did is lost', async () => {
    const store = new ProgressStore(memoryDoor(), () => new Date('2026-03-12T08:00:00.000Z'))
    await store.init()
    const port: SyncPort = {
      fetch: async (pair, rev) => {
        const progress = await store.get('u1', pair)
        return progress !== null && rev > 0 && progress.rev === rev ? { progress: null, notModified: true } : { progress, notModified: false }
      },
      send: (pair, ops) => store.apply('u1', pair, ops),
    }
    const first: SyncState = { progress: finishLesson(emptyProgress('en-it', NOW), 'l1', 0.9, NOW, 'UTC'), outbox: [] }
    const synced = (await runSync({ progress: first.progress, outbox: [{ op: 'days', id: 'x', days: ['2026-03-10'] }] }, port, newId, NOW)).state
    // The phone then worked on, and was killed after the progress reached the disk but before its queue did.
    const later = finishLesson(synced.progress, 'l2', 0.8, new Date('2026-03-11T08:00:00.000Z'), 'UTC')
    const stored = JSON.stringify({ progress: later, outbox: 'lost' })
    const loaded = loadState('en-it', { ...none, state: stored }, NOW, 'UTC', newId)
    const result = await runSync(loaded.state, port, newId, NOW)
    expect(result.error).toBeNull()
    expect((await store.get('u1', 'en-it'))?.completed['l2']?.best).toBe(0.8)
  })

  it('a document from a newer app is flagged and kept raw', () => {
    const newer = JSON.stringify({ progress: { ...emptyProgress('en-it', NOW), schemaVersion: 3 }, outbox: [] })
    const loaded = loadState('en-it', { ...none, state: newer }, NOW, 'UTC', newId)
    expect(loaded.newerVersion).toBe(true)
    expect(loaded.keepRaw).toBe(newer)
  })
})

describe('an upgrade from the previous version', () => {
  it('keeps one raw copy and queues the settings that were never sent', () => {
    const raw = v1({ level: 'A2', reminder: { enabled: true, time: '19:00', days: [1, 2], utcOffsetMin: 120 } })
    const loaded = loadState('en-it', { ...none, legacyProgress: raw }, NOW, 'UTC', newId)
    expect(loaded.keepRaw).toBe(raw)
    const settings = loaded.state.outbox.filter((op) => op.op === 'settings')
    expect(settings).toHaveLength(1)
    expect(settings[0]).toMatchObject({ level: 'A2', reminder: { enabled: true, time: '19:00' } })
  })

  it('queues no settings operation when the settings are the defaults', () => {
    const loaded = loadState('en-it', { ...none, legacyProgress: v1({}) }, NOW, 'UTC', newId)
    expect(loaded.state.outbox.filter((op) => op.op === 'settings')).toEqual([])
  })

  it('a reminder with no offset uses the time zone of the phone, not disabled', () => {
    const raw = v1({ reminder: { enabled: true, time: '19:00', days: [1] } })
    const loaded = loadState('en-it', { ...none, legacyProgress: raw }, NOW, 'Europe/Rome', newId)
    expect(loaded.state.progress.reminder).toMatchObject({ enabled: true, timeZone: 'Europe/Rome' })
  })
})
