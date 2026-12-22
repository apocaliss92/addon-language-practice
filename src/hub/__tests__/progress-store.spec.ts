import { describe, expect, it } from 'vitest'
import { NewerDocument, ProgressStore } from '../progress-store.js'
import { memoryDoor } from './memory-door.js'
import { addWords, emptyProgress, setReminder, reviewWord, DEFAULT_REMINDER, type Progress } from '../../shared/progress.js'
import { diffOps, type ProgressOp } from '../../shared/progress-ops.js'
import { RATING } from '../../shared/fsrs.js'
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

describe('ProgressStore', () => {
  it('declares its collections under the addon name', async () => {
    const door = memoryDoor()
    await new ProgressStore(door).init()
    expect(door.declared).toEqual(['language-practice:progress', 'language-practice:reminded', 'language-practice:progress-damaged'])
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
    expect(await store.get('u1', 'en-it')).toBeNull()
    await store.apply('u1', 'en-it', [{ op: 'days', id: 'a', days: ['2026-03-10'] }])
    expect(door.rows.find((r) => typeof r['fingerprint'] === 'string')?.['raw']).toBe('garbage')
    expect((await store.get('u1', 'en-it'))?.days).toEqual(['2026-03-10'])
  })

  it('a whole v1 row keeps one raw copy before it is rewritten as v2, and only one', async () => {
    const { door, store } = await fresh()
    const v1 = { pair: 'en-it', level: 'A1', completed: { l1: { score: 0.7, at: '2026-03-01T08:00:00.000Z' } }, cards: {}, streak: { count: 1, lastDay: '2026-03-09' }, updatedAt: '2026-03-09T08:00:00.000Z' }
    door.rows.push({ userId: 'u1', pair: 'en-it', state: v1, reminderEnabled: false, updatedAt: 'x' })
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
    await store.apply('u1', 'en-it', [{ op: 'days', id: 'a', days: ['2026-03-10'] }])
    await store.apply('u2', 'en-it', [{ op: 'days', id: 'a', days: ['2026-03-10'] }])
    await store.markReminded('u1', '2026-03-10')
    expect(await store.deleteUser('u1')).toBe(1)
    expect(door.rows.map((r) => r['userId'])).toEqual(['u2'])
  })
})
