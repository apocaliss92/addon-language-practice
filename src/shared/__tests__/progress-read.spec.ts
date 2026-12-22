import { describe, expect, it } from 'vitest'
import { ACTIVITIES, emptyProgress, addWords, ProgressSchema } from '../progress.js'
import { fingerprint, readProgress } from '../progress-read.js'

const NOW = new Date('2026-03-10T08:00:00.000Z')

const v1 = {
  pair: 'en-it',
  level: 'A2',
  completed: { l1: { score: 0.9, at: '2026-03-01T08:00:00.000Z' } },
  cards: { w1: { due: '2026-03-02T08:00:00.000Z', stability: 2, difficulty: 5, reps: 1, lapses: 0, lastReview: '2026-03-01T08:00:00.000Z', state: 'review' } },
  streak: { count: 3, lastDay: '2026-03-10' },
  reminder: { enabled: true, time: '19:00', days: [1, 2], utcOffsetMin: 120, locale: 'it' },
  updatedAt: '2026-03-10T07:00:00.000Z',
}

describe('readProgress', () => {
  it('reads a whole current document unchanged, with nothing dropped', () => {
    const p = addWords(emptyProgress('en-it', NOW), [{ id: 'w1' }], NOW)
    const read = readProgress(JSON.parse(JSON.stringify(p)), 'en-it', NOW)
    expect(read?.progress).toEqual(p)
    expect(read?.dropped).toEqual([])
    expect(read?.migratedFrom).toBeNull()
  })

  it('migrates a version-1 document on read: lessons finished, streak days, time zone, defaults', () => {
    const read = readProgress(v1, 'en-it', NOW)
    expect(read?.migratedFrom).toBe(1)
    expect(read?.dropped).toEqual([])
    const p = read?.progress
    expect(ProgressSchema.safeParse(p).success).toBe(true)
    expect(p?.level).toBe('A2')
    expect(p?.completed['l1']).toMatchObject({ best: 0.9, finished: true, run: 0, outcomes: {} })
    expect(p?.cards['w1']?.reps).toBe(1)
    expect(p?.days).toEqual(['2026-03-08', '2026-03-09', '2026-03-10'])
    expect(p?.reminder).toMatchObject({ enabled: true, locale: 'it', timeZone: 'Etc/GMT-2' })
    expect(p?.reviewMinutes).toBe(10)
    expect(p?.activities).toEqual(ACTIVITIES)
  })

  it('salvages what parses: one bad card and a bad reminder do not take the lessons and the other cards with them', () => {
    const damaged = {
      ...v1,
      cards: { ...v1.cards, bad: { due: 5 } },
      reminder: { enabled: 'yes' },
    }
    const read = readProgress(damaged, 'en-it', NOW)
    expect(Object.keys(read?.progress.cards ?? {})).toEqual(['w1'])
    expect(read?.progress.completed['l1']?.best).toBe(0.9)
    expect(read?.progress.reminder.enabled).toBe(false)
    expect(read?.dropped).toEqual(expect.arrayContaining([{ part: 'cards', count: 1 }, { part: 'reminder', count: 1 }]))
  })

  it('a document from a newer version is read for what it has and flagged, so it is kept', () => {
    const read = readProgress({ ...emptyProgress('en-it', NOW), schemaVersion: 3, fresh: [1] }, 'en-it', NOW)
    expect(read?.dropped).toEqual([{ part: 'newer-version', count: 1 }])
  })

  it('an activity id from a newer client is ignored, not a failure', () => {
    const read = readProgress({ ...emptyProgress('en-it', NOW), activities: ['cards', 'telepathy'] }, 'en-it', NOW)
    expect(read?.progress.activities).toEqual(['cards'])
    expect(read?.dropped).toEqual([])
  })

  it('the retired lesson activity is dropped silently; a set of only that means every activity', () => {
    expect((ACTIVITIES as readonly string[]).includes('lesson')).toBe(false)
    const mixed = readProgress({ ...emptyProgress('en-it', NOW), activities: ['cards', 'lesson'] }, 'en-it', NOW)
    expect(mixed?.progress.activities).toEqual(['cards'])
    expect(mixed?.dropped).toEqual([])
    const alone = readProgress({ ...emptyProgress('en-it', NOW), activities: ['lesson'] }, 'en-it', NOW)
    expect(alone?.progress.activities).toEqual(ACTIVITIES)
    expect(alone?.dropped).toEqual([])
  })

  it('nothing to read: not an object, or no usable pair', () => {
    expect(readProgress('x', 'en-it', NOW)).toBeNull()
    expect(readProgress(null, 'en-it', NOW)).toBeNull()
    expect(readProgress({ pair: 'zz' }, null, NOW)).toBeNull()
  })

  it('the row key stands in for a missing pair', () => {
    expect(readProgress({ ...v1, pair: undefined }, 'en-it', NOW)?.progress.pair).toBe('en-it')
  })
})

describe('fingerprint', () => {
  it('is stable for equal values and differs for different ones', () => {
    expect(fingerprint({ a: 1 })).toBe(fingerprint({ a: 1 }))
    expect(fingerprint({ a: 1 })).not.toBe(fingerprint({ a: 2 }))
  })
})
