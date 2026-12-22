import { describe, expect, it } from 'vitest'
import { addWords, emptyProgress, mergeProgress, reviewWord, type Progress } from '../progress.js'
import { ackOf, applyOps, diffOps, type ProgressOp } from '../progress-ops.js'
import { RATING } from '../fsrs.js'
import { MAX_OUTBOX_BYTES, OpsRejected, applyLocalChange, runSync, type SyncPort, type SyncState } from '../sync.js'
import { finishLesson } from './fixtures.js'

const NOW = new Date('2026-03-10T08:00:00.000Z')
let counter = 0
const newId = (): string => `id${(counter += 1)}`

/** A hub in memory: the document, the applied ids, and a count of what it was sent. */
function hub(initial: Progress = emptyProgress('en-it', NOW)): { port: SyncPort; doc: () => Progress; sent: ProgressOp[]; fetches: number[] } {
  let doc = initial
  let ids: readonly string[] = []
  const sent: ProgressOp[] = []
  const fetches: number[] = []
  return {
    doc: () => doc,
    sent,
    fetches,
    port: {
      fetch: async (_pair, known) => {
        fetches.push(known)
        return known === doc.rev && known !== 0 ? { progress: null, notModified: true } : { progress: doc, notModified: false }
      },
      send: async (_pair, ops) => {
        sent.push(...ops)
        const result = applyOps(doc, ops, ids, new Date('2026-12-31T00:00:00.000Z'))
        doc = result.progress
        ids = result.appliedIds
        return ackOf(doc, result.applied)
      },
    },
  }
}

describe('a queue that cannot be trusted (dirty)', () => {
  const changed = (): SyncState => {
    const base = addWords(emptyProgress('en-it', NOW), [{ id: 'w1' }, { id: 'w2' }], NOW)
    return { progress: { ...reviewWord(base, 'w1', RATING.good, NOW, 'UTC'), rev: 1 }, outbox: [] }
  }

  it('reads the whole hub document and sends the difference, even when the hub revision is the one the phone holds', async () => {
    const h = hub({ ...emptyProgress('en-it', NOW), rev: 1 })
    const state = { ...changed(), dirty: true }
    const result = await runSync(state, h.port, newId, NOW)
    expect(result.error).toBeNull()
    expect(h.fetches).toEqual([0])
    expect(h.doc().cards['w1']?.reps).toBe(1)
    expect(result.state.dirty).toBeUndefined()
  })

  it('without the flag the same state sends nothing (the empty queue is believed)', async () => {
    const h = hub({ ...emptyProgress('en-it', NOW), rev: 1 })
    await runSync(changed(), h.port, newId, NOW)
    expect(h.doc().cards['w1']).toBeUndefined()
  })

  it('also sends when an empty hub answers "not modified" to revision 0', async () => {
    const h = hub()
    const strict: SyncPort = { ...h.port, fetch: async (_pair, known) => (known === 0 ? { progress: null, notModified: true } : h.port.fetch(_pair, known)) }
    const base = addWords(emptyProgress('en-it', NOW), [{ id: 'w1' }], NOW)
    const result = await runSync({ progress: base, outbox: [], dirty: true }, strict, newId, NOW)
    expect(result.error).toBeNull()
    expect(h.doc().cards['w1']).toBeDefined()
  })

  it('stays dirty when the hub cannot be reached', async () => {
    const down: SyncPort = { fetch: async () => { throw new Error('offline') }, send: async () => { throw new Error('offline') } }
    const result = await runSync({ ...changed(), dirty: true }, down, newId, NOW)
    expect(result.error).not.toBeNull()
    expect(result.state.dirty).toBe(true)
  })
})

describe('a batch the hub refuses', () => {
  it('is not confirmed: the state stays dirty, the data stays, and it is sent once per sync, not in a loop', async () => {
    const state: SyncState = { progress: finishLesson(emptyProgress('en-it', NOW), 'l1', 0.9, NOW, 'UTC'), outbox: [] }
    let sends = 0
    const refusing: SyncPort = { fetch: async () => ({ progress: null, notModified: false }), send: async () => { sends += 1; throw new OpsRejected('malformed') } }
    const result = await runSync(state, refusing, newId, NOW)
    expect(result.rejected).toBeGreaterThan(0)
    expect(result.state.dirty).toBe(true)
    expect(result.state.progress.completed['l1']?.best).toBe(0.9)
    expect(sends).toBe(result.rejected)
  })
})

describe('a hub without the operations route (an older hub)', () => {
  it('keeps the progress and the queue, reports the error and does not mark anything confirmed', async () => {
    const base = addWords(emptyProgress('en-it', NOW), [{ id: 'w1' }], NOW)
    const state = applyLocalChange({ progress: base, outbox: [] }, reviewWord(base, 'w1', RATING.good, NOW, 'UTC'), newId)
    const old: SyncPort = { fetch: async () => ({ progress: null, notModified: false }), send: async () => { throw new Error('/progress answered 404') } }
    const result = await runSync(state, old, newId, NOW)
    expect(result.error).toBeInstanceOf(Error)
    expect(result.state.progress.cards['w1']?.reps).toBe(1)
    expect(result.state.outbox.length).toBeGreaterThan(0)
    expect(result.rejected).toBe(0)
  })
})

describe('the queue stays bounded', () => {
  it('a year offline at 50 reviews and one lesson a day keeps the queue under its cap and loses nothing', { timeout: 120_000 }, async () => {
    const words = Array.from({ length: 1500 }, (_, i) => ({ id: `word-${i}` }))
    let progress = addWords(emptyProgress('en-it', NOW), words, NOW)
    let state: SyncState = applyLocalChange({ progress: emptyProgress('en-it', NOW), outbox: [] }, progress, newId)
    let widest = 0
    for (let day = 0; day < 365; day++) {
      const at = new Date(NOW.getTime() + day * 86_400_000)
      let next = progress
      for (let k = 0; k < 50; k++) next = reviewWord(next, `word-${(day * 50 + k) % 3000}`, RATING.good, at, 'UTC')
      next = finishLesson(next, `lesson-${day}`, 0.8, at, 'UTC')
      state = applyLocalChange(state, next, newId)
      progress = next
      widest = Math.max(widest, JSON.stringify(state.outbox).length)
    }
    expect(widest).toBeLessThanOrEqual(MAX_OUTBOX_BYTES)
    expect(state.dirty).toBe(true)
    // nothing was refused or lost: the next sync sends the difference
    const h = hub()
    const result = await runSync(state, h.port, newId, new Date('2026-12-31T00:00:00.000Z'))
    expect(result.error).toBeNull()
    expect(Object.keys(h.doc().completed)).toHaveLength(365)
    expect(Object.keys(h.doc().cards)).toHaveLength(1500)
    expect(result.state.dirty).toBeUndefined()
  })

  it('a queue under the cap holds the last state of each card and lesson, not every step', () => {
    let state: SyncState = { progress: addWords(emptyProgress('en-it', NOW), [{ id: 'w1' }], NOW), outbox: [] }
    for (let i = 0; i < 20; i++) state = applyLocalChange(state, reviewWord(state.progress, 'w1', RATING.good, new Date(NOW.getTime() + i * 3_600_000), 'UTC'), newId)
    const cardOps = state.outbox.filter((op) => op.op === 'cards')
    expect(cardOps).toHaveLength(1)
    expect(cardOps[0]?.op === 'cards' && cardOps[0].cards['w1']?.reps).toBe(20)
    expect(state.dirty).toBeUndefined()
  })

  it('merging what the queue says gives the same document as applying every step', () => {
    let state: SyncState = { progress: emptyProgress('en-it', NOW), outbox: [] }
    for (let i = 0; i < 6; i++) state = applyLocalChange(state, finishLesson(state.progress, `l${i % 3}`, 0.5 + i / 20, new Date(NOW.getTime() + i * 3_600_000), 'UTC'), newId)
    const h = hub()
    const applied = applyOps(h.doc(), state.outbox, [], new Date('2026-12-31T00:00:00.000Z')).progress
    expect(Object.keys(applied.completed).toSorted()).toEqual(['l0', 'l1', 'l2'])
    expect(mergeProgress(applied, state.progress).completed['l2']?.best).toBe(state.progress.completed['l2']?.best)
    expect(diffOps(applied, state.progress, newId).filter((op) => op.op === 'lesson')).toEqual([])
  })
})
