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
