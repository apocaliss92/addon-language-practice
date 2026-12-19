import { describe, expect, it } from 'vitest'
import {
  ProgressSchema,
  completeLesson,
  dayKey,
  dueCount,
  emptyProgress,
  mergeProgress,
  reviewWord,
  shouldRemind,
  unitDone,
  addWords,
  type Progress,
} from '../progress.js'
import { RATING } from '../fsrs.js'

const NOW = new Date('2026-03-10T08:00:00.000Z') // a Tuesday
const at = (iso: string): Date => new Date(iso)

describe('dayKey', () => {
  it('is the local calendar day for the given UTC offset', () => {
    expect(dayKey(at('2026-03-10T23:30:00.000Z'), 0)).toBe('2026-03-10')
    expect(dayKey(at('2026-03-10T23:30:00.000Z'), 120)).toBe('2026-03-11')
    expect(dayKey(at('2026-03-10T00:30:00.000Z'), -60)).toBe('2026-03-09')
  })
})

describe('lessons and streak', () => {
  it('completing a lesson records the best score and starts a streak at 1', () => {
    const p = completeLesson(emptyProgress('en-it', NOW), 'l1', 0.8, NOW, 0)
    expect(p.completed['l1']?.score).toBe(0.8)
    expect(p.streak).toEqual({ count: 1, lastDay: '2026-03-10' })
  })

  it('a second lesson the same day leaves the streak alone, a lower retry keeps the best score', () => {
    let p = completeLesson(emptyProgress('en-it', NOW), 'l1', 0.8, NOW, 0)
    p = completeLesson(p, 'l1', 0.5, at('2026-03-10T18:00:00.000Z'), 0)
    expect(p.streak.count).toBe(1)
    expect(p.completed['l1']?.score).toBe(0.8)
  })

  it('the next day extends the streak, a missed day restarts it', () => {
    let p = completeLesson(emptyProgress('en-it', NOW), 'l1', 1, NOW, 0)
    p = completeLesson(p, 'l2', 1, at('2026-03-11T09:00:00.000Z'), 0)
    expect(p.streak.count).toBe(2)
    p = completeLesson(p, 'l3', 1, at('2026-03-14T09:00:00.000Z'), 0)
    expect(p.streak).toEqual({ count: 1, lastDay: '2026-03-14' })
  })

  it('does not mutate its input', () => {
    const p = emptyProgress('en-it', NOW)
    const before = JSON.stringify(p)
    completeLesson(p, 'l1', 1, NOW, 0)
    expect(JSON.stringify(p)).toBe(before)
  })
})

describe('unitDone', () => {
  const unit = { id: 'u1', title: 'U', lessons: [{ id: 'a' }, { id: 'b' }] }

  it('needs every lesson at or above the minimum score', () => {
    let p = completeLesson(emptyProgress('en-it', NOW), 'a', 0.9, NOW, 0)
    expect(unitDone(unit, p, 0.7)).toBe(false)
    p = completeLesson(p, 'b', 0.6, NOW, 0)
    expect(unitDone(unit, p, 0.7)).toBe(false)
    p = completeLesson(p, 'b', 0.7, NOW, 0)
    expect(unitDone(unit, p, 0.7)).toBe(true)
  })
})

describe('review cards', () => {
  const words = [{ id: 'w1' }, { id: 'w2' }]

  it('new words become due cards; adding twice does not reset a reviewed card', () => {
    let p = addWords(emptyProgress('en-it', NOW), words, NOW)
    expect(dueCount(p, NOW)).toBe(2)
    p = reviewWord(p, 'w1', RATING.good, NOW, 0)
    const before = p.cards['w1']
    p = addWords(p, words, NOW)
    expect(p.cards['w1']).toEqual(before)
    expect(dueCount(p, NOW)).toBe(1)
  })

  it('a reviewed word is due again later, and counts as practice today', () => {
    let p = addWords(emptyProgress('en-it', NOW), words, NOW)
    p = reviewWord(p, 'w1', RATING.good, NOW, 0)
    expect(dueCount(p, at('2026-03-20T08:00:00.000Z'))).toBe(2)
    expect(p.streak.lastDay).toBe('2026-03-10')
  })

  it('reviewing an unknown word changes nothing', () => {
    const p = emptyProgress('en-it', NOW)
    expect(reviewWord(p, 'nope', RATING.good, NOW, 0)).toEqual(p)
  })
})

describe('mergeProgress (offline queue meets the hub copy)', () => {
  const base = addWords(emptyProgress('en-it', NOW), [{ id: 'w1' }], NOW)

  it('keeps the later review of each card, the best score of each lesson and the longer streak', () => {
    const phone = reviewWord(completeLesson(base, 'l1', 0.6, NOW, 0), 'w1', RATING.good, at('2026-03-11T08:00:00.000Z'), 0)
    const hub = completeLesson(reviewWord(base, 'w1', RATING.easy, NOW, 0), 'l1', 0.9, NOW, 0)
    const merged = mergeProgress(phone, hub)
    expect(merged.completed['l1']?.score).toBe(0.9)
    expect(merged.cards['w1']?.lastReview).toBe(phone.cards['w1']?.lastReview)
    expect(merged.streak.lastDay).toBe('2026-03-11')
  })

  it('is symmetric on the data it merges and keeps cards only one side has', () => {
    const a = addWords(emptyProgress('en-it', NOW), [{ id: 'x' }], NOW)
    const b = addWords(emptyProgress('en-it', NOW), [{ id: 'y' }], NOW)
    const ab = mergeProgress(a, b)
    expect(Object.keys(ab.cards).sort()).toEqual(['x', 'y'])
    expect(mergeProgress(b, a).cards).toEqual(ab.cards)
  })

  it('takes the settings (level, reminder) of the side written last', () => {
    const older = { ...base, level: 'A1' as const, updatedAt: '2026-03-10T08:00:00.000Z' }
    const newer = { ...base, level: 'A2' as const, updatedAt: '2026-03-12T08:00:00.000Z' }
    expect(mergeProgress(older, newer).level).toBe('A2')
    expect(mergeProgress(newer, older).level).toBe('A2')
  })
})

describe('ProgressSchema', () => {
  it('round-trips a progress through JSON', () => {
    let p = addWords(emptyProgress('en-it', NOW), [{ id: 'w1' }], NOW)
    p = reviewWord(p, 'w1', RATING.good, NOW, 0)
    const parsed = ProgressSchema.safeParse(JSON.parse(JSON.stringify(p)))
    expect(parsed.success).toBe(true)
    expect(parsed.success && parsed.data).toEqual(p)
  })

  it('rejects a body that is not a progress', () => {
    expect(ProgressSchema.safeParse({ level: 'Z9' }).success).toBe(false)
  })
})

describe('shouldRemind', () => {
  const reminder = { enabled: true, time: '19:00', days: [1, 2, 3, 4, 5], utcOffsetMin: 0 }
  const progress = (over: Partial<Progress> = {}): Progress => ({ ...emptyProgress('en-it', NOW), reminder, ...over })
  const evening = at('2026-03-10T19:05:00.000Z') // Tuesday

  it('fires at or after the time, on a chosen day, when nothing was practised today', () => {
    expect(shouldRemind(evening, progress(), null)).toBe(true)
  })

  it('does not fire before the time', () => {
    expect(shouldRemind(at('2026-03-10T18:59:00.000Z'), progress(), null)).toBe(false)
  })

  it('does not fire on a day the user did not pick', () => {
    expect(shouldRemind(at('2026-03-14T19:05:00.000Z'), progress(), null)).toBe(false)
  })

  it('skips when the user already practised today', () => {
    const practised = completeLesson(progress(), 'l1', 1, at('2026-03-10T07:00:00.000Z'), 0)
    expect(shouldRemind(evening, practised, null)).toBe(false)
  })

  it('fires once per day', () => {
    expect(shouldRemind(evening, progress(), '2026-03-10')).toBe(false)
    expect(shouldRemind(evening, progress(), '2026-03-09')).toBe(true)
  })

  it('does not fire when reminders are off', () => {
    expect(shouldRemind(evening, progress({ reminder: { ...reminder, enabled: false } }), null)).toBe(false)
  })

  it('reads time and weekday in the user local time', () => {
    // 19:05 UTC is 21:05 at +120: past 19:00, and still Tuesday there.
    const plus2 = progress({ reminder: { ...reminder, utcOffsetMin: 120 } })
    expect(shouldRemind(at('2026-03-10T17:30:00.000Z'), plus2, null)).toBe(true) // 19:30 local
    expect(shouldRemind(at('2026-03-10T16:30:00.000Z'), plus2, null)).toBe(false) // 18:30 local
    // Friday 23:30 UTC is already Saturday at +120: not a picked day.
    expect(shouldRemind(at('2026-03-13T23:30:00.000Z'), plus2, null)).toBe(false)
  })
})

describe('ProgressSchema pair and locale', () => {
  it('accepts only <lang>-<lang> from the supported languages', () => {
    expect(ProgressSchema.safeParse(emptyProgress('en-it', NOW)).success).toBe(true)
    for (const bad of ['en', 'en-fr', '../x', 'en-it-a1', 'EN-IT', '']) {
      expect(ProgressSchema.safeParse({ ...emptyProgress('en-it', NOW), pair: bad }).success, bad).toBe(false)
    }
  })

  it('carries an optional reminder locale that must look like a language tag', () => {
    const base = emptyProgress('en-it', NOW)
    expect(ProgressSchema.safeParse({ ...base, reminder: { ...base.reminder, locale: 'it' } }).success).toBe(true)
    expect(ProgressSchema.safeParse({ ...base, reminder: { ...base.reminder, locale: 'x y' } }).success).toBe(false)
  })
})
