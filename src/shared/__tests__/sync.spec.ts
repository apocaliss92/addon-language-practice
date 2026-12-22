import { describe, expect, it } from 'vitest'
import { ProgressStore } from '../../hub/progress-store.js'
import { memoryDoor } from '../../hub/__tests__/memory-door.js'
import { RATING } from '../fsrs.js'
import {
  addWords,
  emptyProgress,
  reviewWord,
  setLevel,
  streakOf,
  type Progress,
} from '../progress.js'
import { OpsRejected, applyLocalChange, runSync, type SyncPort, type SyncState } from '../sync.js'
import { finishLesson } from './fixtures.js'

const PAIR = 'en-it'
const T0 = new Date('2026-03-10T08:00:00.000Z')
const day = (n: number): Date => new Date(T0.getTime() + n * 86_400_000)

let counter = 0
const newId = (): string => `id${(counter += 1)}`

interface Hub {
  readonly store: ProgressStore
  /** Answers lost after the hub applied the batch, to simulate a retry. */
  loseNextAck: boolean
  offline: boolean
  sends: number
}

async function hub(): Promise<Hub> {
  const store = new ProgressStore(memoryDoor(), () => day(5))
  await store.init()
  return { store, loseNextAck: false, offline: false, sends: 0 }
}

function portFor(h: Hub, userId = 'u1'): SyncPort {
  return {
    fetch: async (pair, rev) => {
      if (h.offline) throw new Error('offline')
      const progress = await h.store.get(userId, pair)
      return progress !== null && rev > 0 && progress.rev === rev ? { progress: null, notModified: true } : { progress, notModified: false }
    },
    send: async (pair, ops) => {
      if (h.offline) throw new Error('offline')
      h.sends += 1
      const ack = await h.store.apply(userId, pair, ops)
      if (h.loseNextAck) {
        h.loseNextAck = false
        throw new Error('connection reset')
      }
      return ack
    },
  }
}

/** Everything but the informational timestamp, which each side stamps with its own clock. */
const content = (p: Progress | null): Progress | null => (p === null ? null : { ...p, updatedAt: '' })
const phone = (): SyncState => ({ progress: emptyProgress(PAIR, T0), outbox: [] })
const act = (s: SyncState, change: (p: Progress) => Progress): SyncState => applyLocalChange(s, change(s.progress), newId)

describe('phone and hub sync as small operations', () => {
  it('a 5,000-card local document uploads in batches and reads back whole', async () => {
    const h = await hub()
    const big = addWords(emptyProgress(PAIR, T0), Array.from({ length: 5000 }, (_, i) => ({ id: `w${i}` })), T0)
    const result = await runSync({ progress: big, outbox: [] }, portFor(h), newId, T0)
    expect(result.error).toBeNull()
    expect(result.state.outbox).toEqual([])
    expect(Object.keys((await h.store.get('u1', PAIR))?.cards ?? {})).toHaveLength(5000)
    // A single answer afterwards is one small operation.
    const next = act(result.state, (p) => reviewWord(p, 'w7', RATING.good, day(1), 'UTC'))
    expect(JSON.stringify(next.outbox).length).toBeLessThan(2 * 1024)
  })

  it('two devices that worked apart converge on the same document', async () => {
    const h = await hub()
    let a = act(phone(), (p) => finishLesson(addWords(p, [{ id: 'x' }], T0), 'l1', 0.8, T0, 'UTC'))
    let b = act(phone(), (p) => finishLesson(addWords(p, [{ id: 'y' }], T0), 'l2', 0.9, day(1), 'UTC'))
    a = (await runSync(a, portFor(h), newId, T0)).state
    b = (await runSync(b, portFor(h), newId, T0)).state
    a = (await runSync(a, portFor(h), newId, T0)).state
    b = (await runSync(b, portFor(h), newId, T0)).state
    expect(content(a.progress)).toEqual(content(b.progress))
    const onHub = await h.store.get('u1', PAIR)
    expect(content(a.progress)).toEqual(content(onHub))
    for (const side of [a.progress, b.progress]) {
      expect(Object.keys(side.cards).sort()).toEqual(['x', 'y'])
      expect(Object.keys(side.completed).sort()).toEqual(['l1', 'l2'])
    }
    expect(a.progress.cards).toEqual(onHub?.cards)
    expect(a.progress.days).toEqual(onHub?.days)
  })

  it('the streak counts the days of both devices, which neither saw whole', async () => {
    const h = await hub()
    let a = act(phone(), (p) => finishLesson(finishLesson(p, 'l1', 1, day(0), 'UTC'), 'l2', 1, day(1), 'UTC'))
    let b = act(phone(), (p) => finishLesson(finishLesson(p, 'l3', 1, day(1), 'UTC'), 'l4', 1, day(2), 'UTC'))
    a = (await runSync(a, portFor(h), newId, T0)).state
    b = (await runSync(b, portFor(h), newId, T0)).state
    a = (await runSync(a, portFor(h), newId, T0)).state
    expect(streakOf(a.progress.days, '2026-03-12')).toBe(3)
    expect(streakOf(b.progress.days, '2026-03-12')).toBe(3)
  })

  it('works offline: changes queue, survive, and go out once the hub is back', async () => {
    const h = await hub()
    h.offline = true
    let s = act(phone(), (p) => finishLesson(p, 'l1', 0.8, T0, 'UTC'))
    const failed = await runSync(s, portFor(h), newId, T0)
    expect(failed.error).not.toBeNull()
    expect(failed.state.outbox.length).toBeGreaterThan(0)
    // The queue is plain JSON: it survives a restart of the app.
    s = { progress: failed.state.progress, outbox: JSON.parse(JSON.stringify(failed.state.outbox)) }
    h.offline = false
    const ok = await runSync(s, portFor(h), newId, T0)
    expect(ok.error).toBeNull()
    expect(ok.state.outbox).toEqual([])
    expect((await h.store.get('u1', PAIR))?.completed['l1']?.best).toBe(0.8)
  })

  it('a batch whose answer was lost is applied once: the retry changes nothing on the hub', async () => {
    const h = await hub()
    const s = act(phone(), (p) => setLevel(finishLesson(p, 'l1', 0.8, T0, 'UTC'), 'A2', T0))
    h.loseNextAck = true
    const first = await runSync(s, portFor(h), newId, T0)
    expect(first.error).not.toBeNull()
    const afterFirst = await h.store.get('u1', PAIR)
    // The retry goes out with the operations the failed attempt left queued: the same ids.
    const again = await portFor(h).send(PAIR, first.state.outbox)
    expect(again.applied).toBe(0)
    expect(again.rev).toBe(afterFirst?.rev)
    expect(again.settings.settingsRev).toBe(1)
    // And a normal sync afterwards finds nothing left to send.
    const sendsBefore = h.sends
    const settled = await runSync(first.state, portFor(h), newId, T0)
    expect(settled.state.outbox).toEqual([])
    expect(h.sends).toBe(sendsBefore)
  })

  it('a settings change made on a phone with a clock years ahead does not beat a later change made on the hub', async () => {
    const h = await hub()
    const future = new Date('2031-01-01T00:00:00.000Z')
    let wrongClock = act(phone(), (p) => setLevel(p, 'A1', future))
    wrongClock = (await runSync(wrongClock, portFor(h), newId, T0)).state
    let other = (await runSync(phone(), portFor(h), newId, T0)).state
    other = act(other, (p) => setLevel(p, 'B1', T0))
    other = (await runSync(other, portFor(h), newId, T0)).state
    wrongClock = (await runSync(wrongClock, portFor(h), newId, T0)).state
    expect(wrongClock.progress.level).toBe('B1')
    expect((await h.store.get('u1', PAIR))?.level).toBe('B1')
  })

  it('a settings change still waiting to be sent is not overwritten by the hub copy; the hub counts it after the one it already has', async () => {
    const h = await hub()
    let other = (await runSync(phone(), portFor(h), newId, T0)).state
    other = (await runSync(act(other, (p) => setLevel(p, 'B1', T0)), portFor(h), newId, T0)).state
    // This phone chose A1 while offline, without having seen B1.
    const waiting = act(phone(), (p) => setLevel(p, 'A1', T0))
    const result = await runSync(waiting, portFor(h), newId, T0)
    expect(result.state.progress.level).toBe('A1')
    expect(await h.store.get('u1', PAIR)).toMatchObject({ level: 'A1', settingsRev: 2 })
  })

  it('a batch the hub calls malformed is dropped, not retried forever', async () => {
    const h = await hub()
    const port: SyncPort = { ...portFor(h), send: async () => { throw new OpsRejected('bad') } }
    const s = act(phone(), (p) => finishLesson(p, 'l1', 1, T0, 'UTC'))
    const result = await runSync(s, port, newId, T0)
    expect(result.error).toBeNull()
    expect(result.state.outbox).toEqual([])
  })

  it('does not download the document again when the hub revision is the one the phone already holds', async () => {
    const h = await hub()
    let s = act(phone(), (p) => finishLesson(p, 'l1', 1, T0, 'UTC'))
    s = (await runSync(s, portFor(h), newId, T0)).state
    let fetched = 0
    const counting: SyncPort = { ...portFor(h), fetch: async (pair, rev) => { const r = await portFor(h).fetch(pair, rev); if (!r.notModified) fetched += 1; return r } }
    await runSync(s, counting, newId, T0)
    expect(fetched).toBe(0)
  })

  it('settings changed several times before a sync wait as ONE operation, based on the revision they started from', () => {
    let s = phone()
    s = act(s, (p) => setLevel(p, 'A2', T0))
    s = act(s, (p) => setLevel(p, 'B1', T0))
    const settings = s.outbox.filter((op) => op.op === 'settings')
    expect(settings).toHaveLength(1)
    expect(settings[0]).toMatchObject({ level: 'B1', basedOn: 0 })
  })
})
