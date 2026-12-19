import { describe, expect, it } from 'vitest'
import { ProgressStore, type StoreDoor } from '../progress-store.js'
import { addWords, completeLesson, emptyProgress, setReminder, reviewWord, DEFAULT_REMINDER } from '../../shared/progress.js'
import { RATING } from '../../shared/fsrs.js'

type Row = Record<string, unknown>

/** An in-memory door that honours the composite key like the real store: an upsert on the conflict columns replaces the row. */
function memoryDoor(): StoreDoor & { readonly rows: Row[]; readonly declared: string[] } {
  const rows: Row[] = []
  const declared: string[] = []
  return {
    rows,
    declared,
    declare: async (declaration) => {
      declared.push(declaration.collection)
    },
    query: async (_collection, where) =>
      rows.filter((row) => Object.entries(where ?? {}).every(([key, value]) => row[key] === value)).map((row) => ({ ...row })),
    upsert: async (_collection, conflict, batch) => {
      for (const incoming of batch) {
        const at = rows.findIndex((row) => conflict.every((key) => row[key] === incoming[key]))
        if (at === -1) rows.push({ ...incoming })
        else rows[at] = { ...incoming }
      }
    },
    deleteWhere: async (_collection, where) => {
      const before = rows.length
      for (let i = rows.length - 1; i >= 0; i--) {
        const row = rows[i]
        if (row !== undefined && Object.entries(where).every(([key, value]) => row[key] === value)) rows.splice(i, 1)
      }
      return before - rows.length
    },
  }
}

const NOW = new Date('2026-03-10T08:00:00.000Z')

describe('ProgressStore', () => {
  it('declares its collection under the addon name', async () => {
    const door = memoryDoor()
    await new ProgressStore(door).init()
    expect(door.declared).toEqual(['language-practice:progress'])
  })

  it('returns null for a user with no progress, and what was saved for one that has', async () => {
    const store = new ProgressStore(memoryDoor())
    await store.init()
    expect(await store.get('u1', 'en-it')).toBeNull()
    const saved = await store.save('u1', completeLesson(emptyProgress('en-it', NOW), 'l1', 0.9, NOW, 0))
    expect(await store.get('u1', 'en-it')).toEqual(saved)
  })

  it('keeps each user apart', async () => {
    const store = new ProgressStore(memoryDoor())
    await store.init()
    await store.save('u1', completeLesson(emptyProgress('en-it', NOW), 'l1', 0.9, NOW, 0))
    expect(await store.get('u2', 'en-it')).toBeNull()
  })

  it('merges an incoming copy with the stored one instead of overwriting it', async () => {
    const store = new ProgressStore(memoryDoor())
    await store.init()
    const base = addWords(emptyProgress('en-it', NOW), [{ id: 'w1' }, { id: 'w2' }], NOW)
    await store.save('u1', reviewWord(base, 'w1', RATING.good, NOW, 0))
    // The phone was offline, never saw that review, and sends its own work later.
    const phone = completeLesson(base, 'l9', 0.8, new Date('2026-03-11T08:00:00.000Z'), 0)
    const merged = await store.save('u1', phone)
    expect(merged.cards['w1']?.reps).toBe(1)
    expect(merged.completed['l9']?.score).toBe(0.8)
  })

  it('lists only the learners with reminders on, with the last day one was sent', async () => {
    const store = new ProgressStore(memoryDoor())
    await store.init()
    await store.save('on', setReminder(emptyProgress('en-it', NOW), { ...DEFAULT_REMINDER, enabled: true }, NOW))
    await store.save('off', emptyProgress('en-it', NOW))
    const before = await store.reminderCandidates()
    expect(before.map((c) => c.userId)).toEqual(['on'])
    expect(before[0]?.lastReminderDay).toBeNull()
    await store.markReminded('on', 'en-it', '2026-03-10')
    expect((await store.reminderCandidates())[0]?.lastReminderDay).toBe('2026-03-10')
  })

  it('a later save keeps the day a reminder was sent', async () => {
    const store = new ProgressStore(memoryDoor())
    await store.init()
    await store.save('on', setReminder(emptyProgress('en-it', NOW), { ...DEFAULT_REMINDER, enabled: true }, NOW))
    await store.markReminded('on', 'en-it', '2026-03-10')
    await store.save('on', completeLesson(emptyProgress('en-it', NOW), 'l1', 1, NOW, 0))
    expect((await store.reminderCandidates())[0]?.lastReminderDay).toBe('2026-03-10')
  })

  it('deletes everything a user has', async () => {
    const door = memoryDoor()
    const store = new ProgressStore(door)
    await store.init()
    await store.save('u1', emptyProgress('en-it', NOW))
    await store.save('u1', emptyProgress('it-en', NOW))
    await store.save('u2', emptyProgress('en-it', NOW))
    expect(await store.deleteUser('u1')).toBe(2)
    expect(door.rows.map((r) => r['userId'])).toEqual(['u2'])
  })

  it('treats a stored row that no longer parses as no progress, not as a crash', async () => {
    const door = memoryDoor()
    const store = new ProgressStore(door)
    await store.init()
    door.rows.push({ userId: 'u1', pair: 'en-it', state: { level: 'Z9' }, reminderEnabled: false, lastReminderDay: null, updatedAt: 'x' })
    expect(await store.get('u1', 'en-it')).toBeNull()
  })
})
