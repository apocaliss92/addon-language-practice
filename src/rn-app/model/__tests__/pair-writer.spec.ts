import { describe, expect, it } from 'vitest'
import { keysOf } from '../../../shared/layout.js'
import { addWords, emptyProgress, reviewWord } from '../../../shared/progress.js'
import { diffOps } from '../../../shared/progress-ops.js'
import { serialiseState } from '../../../shared/local-state.js'
import { RATING } from '../../../shared/fsrs.js'
import { applyLocalChange, type SyncState } from '../../../shared/sync.js'
import { loadPair, type KeyValues } from '../phone-store.js'
import { PairWriter } from '../pair-writer.js'

const NOW = new Date('2026-03-10T08:00:00.000Z')
let counter = 0
const newId = (): string => `w${(counter += 1)}`
const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

describe('the writer of a pair', () => {
  it('an update made while the one-time move is running writes after it, never during', async () => {
    const progress = addWords(emptyProgress('en-it', NOW), Array.from({ length: 30 }, (_, i) => ({ id: `word-${i}` })), NOW)
    const old: SyncState = { progress, outbox: diffOps(emptyProgress('en-it', NOW), progress, newId) }
    const data = new Map<string, string>([['state:en-it', serialiseState(old)]])
    const log: string[] = []
    const slow: KeyValues = {
      getItem: async (key) => data.get(key) ?? null,
      setItem: async (key, value) => {
        await wait(2)
        log.push(`set ${key}`)
        data.set(key, value)
      },
      removeItem: async (key) => {
        log.push(`remove ${key}`)
        data.delete(key)
      },
    }
    const writer = new PairWriter(() => slow, { warn: () => undefined }, () => undefined)
    const loaded = await loadPair(slow, 'en-it', NOW, 'UTC', newId)
    expect(loaded.migrate).toBe(true)
    const moving = writer.setUp('en-it', loaded)
    // the learner answers at once, before the move has finished
    writer.save(applyLocalChange(loaded.state, reviewWord(loaded.state.progress, 'word-1', RATING.good, new Date('2026-03-11T08:00:00.000Z'), 'UTC'), newId))
    await moving
    await writer.idle()
    const removals = log.flatMap((l, i) => (l.startsWith('remove ') ? [i] : []))
    expect(removals.length).toBeGreaterThan(0)
    const removedOld = Math.max(...removals)
    // nothing of the update was written before the move finished
    const firstUpdateWrite = log.findIndex((l, i) => i > log.indexOf(`set ${keysOf('en-it').head}`) && l.startsWith('set '))
    const heads = log.flatMap((l, i) => (l === `set ${keysOf('en-it').head}` ? [i] : []))
    // the move's own head write comes first; the update's head write comes after the old key went
    expect(heads).toHaveLength(2)
    expect(firstUpdateWrite === -1 || firstUpdateWrite > removedOld).toBe(true)
    expect(heads[1]).toBeGreaterThan(removedOld)
    expect((await loadPair(slow, 'en-it', NOW, 'UTC', newId)).state.progress.cards['word-1']?.reps).toBe(1)
  })
})

describe('a write that throws', () => {
  const quiet: KeyValues = { getItem: async () => null, setItem: async () => undefined, removeItem: async () => undefined }

  it('reaches its caller, is logged and reported, and the write behind it still runs', async () => {
    const warnings: string[] = []
    const failures: string[] = []
    const writer = new PairWriter(() => quiet, { warn: (m) => warnings.push(m) }, () => undefined, (m) => failures.push(m))
    const ran: string[] = []
    const first = writer.run(async () => {
      throw new Error('storage gone')
    })
    const second = writer.run(async () => {
      ran.push('second')
    })
    await expect(first).rejects.toThrow('storage gone')
    await second
    expect(ran).toEqual(['second'])
    expect(failures).toEqual(['storage gone'])
    expect(warnings.some((w) => w.includes('write on the phone failed'))).toBe(true)
  })

  it('a save whose report throws does not stop the next save', async () => {
    const data = new Map<string, string>()
    const store: KeyValues = { getItem: async (k) => data.get(k) ?? null, setItem: async (k, v) => void data.set(k, v), removeItem: async (k) => void data.delete(k) }
    let reports = 0
    const failures: string[] = []
    const writer = new PairWriter(() => store, { warn: () => undefined }, () => {
      reports += 1
      if (reports === 1) throw new Error('report failed')
    }, (m) => failures.push(m))
    const progress = addWords(emptyProgress('en-it', NOW), [{ id: 'a' }], NOW)
    const state: SyncState = { progress, outbox: diffOps(emptyProgress('en-it', NOW), progress, newId) }
    writer.save(state)
    writer.save(state)
    await writer.idle()
    expect(reports).toBe(2)
    expect(failures).toEqual(['report failed'])
    expect(data.has(keysOf('en-it').head)).toBe(true)
  })

  it('a store that throws while saving is reported as not saved, and the next save runs', async () => {
    let broken = true
    const data = new Map<string, string>()
    const store: KeyValues = {
      getItem: async (k) => data.get(k) ?? null,
      setItem: async (k, v) => {
        if (broken) throw new Error('disk full')
        data.set(k, v)
      },
      removeItem: async (k) => void data.delete(k),
    }
    const landed: boolean[] = []
    const writer = new PairWriter(() => store, { warn: () => undefined }, (ok) => landed.push(ok))
    const progress = addWords(emptyProgress('en-it', NOW), [{ id: 'a' }], NOW)
    const state: SyncState = { progress, outbox: diffOps(emptyProgress('en-it', NOW), progress, newId) }
    writer.save(state)
    await writer.idle()
    broken = false
    writer.save(state)
    await writer.idle()
    expect(landed).toEqual([false, true])
    expect(writer.saved).toBe(state)
  })
})
