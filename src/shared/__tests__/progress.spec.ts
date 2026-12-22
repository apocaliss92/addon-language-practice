import { describe, expect, it } from 'vitest'
import {
  ACTIVITIES,
  ProgressSchema,
  addWords,
  completeDailyBlocks,
  completeLesson,
  currentStreak,
  dayKey,
  dueCount,
  emptyProgress,
  markExerciseSkipped,
  lessonDone,
  markExerciseDone,
  mergeProgress,
  resumeIndex,
  reviewWord,
  setActivities,
  shouldRemind,
  startRepeat,
  streakOf,
  unitDone,
  type Progress,
} from '../progress.js'
import { RATING } from '../fsrs.js'

const NOW = new Date('2026-03-10T08:00:00.000Z') // a Tuesday
const at = (iso: string): Date => new Date(iso)
const Z = 'UTC'

describe('dayKey', () => {
  it('is the local calendar day in the zone', () => {
    expect(dayKey(at('2026-03-10T23:30:00.000Z'), Z)).toBe('2026-03-10')
    expect(dayKey(at('2026-03-10T23:30:00.000Z'), 'Europe/Rome')).toBe('2026-03-11')
    expect(dayKey(at('2026-03-10T00:30:00.000Z'), 'America/New_York')).toBe('2026-03-09')
  })

  it('an unknown zone name falls back to UTC instead of throwing', () => {
    expect(dayKey(at('2026-03-10T23:30:00.000Z'), 'Not/AZone')).toBe('2026-03-10')
  })
})

describe('streak from the days practised', () => {
  it('practising adds today once; a second lesson the same day changes nothing', () => {
    let p = completeLesson(emptyProgress('en-it', NOW), 'l1', 0.8, NOW, Z)
    p = completeLesson(p, 'l2', 0.5, at('2026-03-10T18:00:00.000Z'), Z)
    expect(p.days).toEqual(['2026-03-10'])
    expect(currentStreak(p, NOW, Z)).toBe(1)
  })

  it('the next day extends it, a missed day restarts it', () => {
    let p = completeLesson(emptyProgress('en-it', NOW), 'l1', 1, NOW, Z)
    p = completeLesson(p, 'l2', 1, at('2026-03-11T09:00:00.000Z'), Z)
    expect(currentStreak(p, at('2026-03-11T10:00:00.000Z'), Z)).toBe(2)
    p = completeLesson(p, 'l3', 1, at('2026-03-14T09:00:00.000Z'), Z)
    expect(currentStreak(p, at('2026-03-14T10:00:00.000Z'), Z)).toBe(1)
  })

  it('is not lost until a whole day passes without practice', () => {
    expect(streakOf(['2026-03-09', '2026-03-10'], '2026-03-11')).toBe(2)
    expect(streakOf(['2026-03-09', '2026-03-10'], '2026-03-12')).toBe(0)
  })

  it('two devices that each saw only some of the days agree on the whole run once merged', () => {
    const a = { ...emptyProgress('en-it', NOW), days: ['2026-03-08', '2026-03-09'] }
    const b = { ...emptyProgress('en-it', NOW), days: ['2026-03-09', '2026-03-10'] }
    expect(mergeProgress(a, b).days).toEqual(['2026-03-08', '2026-03-09', '2026-03-10'])
    expect(streakOf(mergeProgress(a, b).days, '2026-03-10')).toBe(3)
    expect(mergeProgress(b, a)).toEqual(mergeProgress(a, b))
  })

  it('does not mutate its input', () => {
    const p = emptyProgress('en-it', NOW)
    const before = JSON.stringify(p)
    completeLesson(p, 'l1', 1, NOW, Z)
    expect(JSON.stringify(p)).toBe(before)
  })
})

describe('a lesson left half-way', () => {
  const ids = ['e1', 'e2', 'e3']

  it('stores the exercises done and resumes at the next one; it is finished when all are done', () => {
    let p = markExerciseDone(emptyProgress('en-it', NOW), 'l1', 'e1', ids, 0.5, NOW, Z)
    p = markExerciseDone(p, 'l1', 'e2', ids, 0.6, NOW, Z)
    expect(resumeIndex(p, 'l1', ids)).toBe(2)
    expect(lessonDone(p, 'l1', 0)).toBe(false)
    p = markExerciseDone(p, 'l1', 'e3', ids, 0.8, NOW, Z)
    expect(resumeIndex(p, 'l1', ids)).toBeNull()
    expect(lessonDone(p, 'l1')).toBe(true)
  })

  it('two devices that did different exercises merge to the union', () => {
    const a = markExerciseDone(emptyProgress('en-it', NOW), 'l1', 'e1', ids, 0.5, NOW, Z)
    const b = markExerciseDone(emptyProgress('en-it', NOW), 'l1', 'e3', ids, 0.7, NOW, Z)
    const merged = mergeProgress(a, b)
    expect(merged.completed['l1']?.done).toEqual(['e1', 'e3'])
    expect(resumeIndex(merged, 'l1', ids)).toBe(1)
    expect(mergeProgress(b, a).completed).toEqual(merged.completed)
  })

  it('repeating a finished lesson starts at the first exercise and never lowers the best score or the finished state', () => {
    let p = completeLesson(emptyProgress('en-it', NOW), 'l1', 0.9, NOW, Z)
    p = startRepeat(p, 'l1', NOW)
    expect(resumeIndex(p, 'l1', ids)).toBe(0)
    p = markExerciseDone(p, 'l1', 'e1', ids, 0.4, NOW, Z)
    expect(p.completed['l1']).toMatchObject({ score: 0.9, finished: true, run: 1, done: ['e1'] })
    // A copy still in the old run cannot bring its exercises back into the new one.
    const stale = completeLesson(emptyProgress('en-it', NOW), 'l1', 0.9, NOW, Z)
    expect(mergeProgress(p, stale).completed['l1']?.done).toEqual(['e1'])
  })

  it('a unit is done only when every lesson is finished at the minimum score', () => {
    const unit = { lessons: [{ id: 'a' }, { id: 'b' }] }
    let p = completeLesson(emptyProgress('en-it', NOW), 'a', 0.9, NOW, Z)
    expect(unitDone(unit, p, 0.7)).toBe(false)
    p = completeLesson(p, 'b', 0.6, NOW, Z)
    expect(unitDone(unit, p, 0.7)).toBe(false)
    p = completeLesson(p, 'b', 0.7, NOW, Z)
    expect(unitDone(unit, p, 0.7)).toBe(true)
    const partial = markExerciseDone(emptyProgress('en-it', NOW), 'a', 'e1', ids, 1, NOW, Z)
    expect(unitDone({ lessons: [{ id: 'a' }] }, partial, 0.7)).toBe(false)
  })
})

describe('daily record', () => {
  it('keeps the completed blocks per local day and merges by union', () => {
    const a = completeDailyBlocks(emptyProgress('en-it', NOW), '2026-03-10', ['cards', 'writing'], NOW)
    const b = completeDailyBlocks(emptyProgress('en-it', NOW), '2026-03-10', ['writing', 'reading'], NOW)
    expect(mergeProgress(a, b).daily).toEqual({ '2026-03-10': ['cards', 'reading', 'writing'] })
    expect(mergeProgress(b, a).daily).toEqual(mergeProgress(a, b).daily)
  })
})

describe('review cards', () => {
  const words = [{ id: 'w1' }, { id: 'w2' }]

  it('new words become due cards; adding twice does not reset a reviewed card', () => {
    let p = addWords(emptyProgress('en-it', NOW), words, NOW)
    expect(dueCount(p, NOW)).toBe(2)
    p = reviewWord(p, 'w1', RATING.good, NOW, Z)
    const before = p.cards['w1']
    p = addWords(p, words, NOW)
    expect(p.cards['w1']).toEqual(before)
    expect(dueCount(p, NOW)).toBe(1)
  })

  it('a reviewed word is due again later, and counts as practice today', () => {
    let p = addWords(emptyProgress('en-it', NOW), words, NOW)
    p = reviewWord(p, 'w1', RATING.good, NOW, Z)
    expect(dueCount(p, at('2026-03-20T08:00:00.000Z'))).toBe(2)
    expect(p.days).toEqual(['2026-03-10'])
  })

  it('reviewing an unknown word changes nothing', () => {
    const p = emptyProgress('en-it', NOW)
    expect(reviewWord(p, 'nope', RATING.good, NOW, Z)).toEqual(p)
  })
})

describe('mergeProgress', () => {
  const base = addWords(emptyProgress('en-it', NOW), [{ id: 'w1' }], NOW)

  it('keeps the later review of each card and the best score of each lesson', () => {
    const phone = reviewWord(completeLesson(base, 'l1', 0.6, NOW, Z), 'w1', RATING.good, at('2026-03-11T08:00:00.000Z'), Z)
    const hub = completeLesson(reviewWord(base, 'w1', RATING.easy, NOW, Z), 'l1', 0.9, NOW, Z)
    const merged = mergeProgress(phone, hub)
    expect(merged.completed['l1']?.score).toBe(0.9)
    expect(merged.cards['w1']?.lastReview).toBe(phone.cards['w1']?.lastReview)
  })

  it('is symmetric and keeps cards only one side has', () => {
    const a = addWords(emptyProgress('en-it', NOW), [{ id: 'x' }], NOW)
    const b = addWords(emptyProgress('en-it', NOW), [{ id: 'y' }], NOW)
    expect(Object.keys(mergeProgress(a, b).cards).sort()).toEqual(['x', 'y'])
    expect(mergeProgress(b, a)).toEqual(mergeProgress(a, b))
  })

  it('settings follow the hub revision, never the clock: a phone with a wrong clock does not win', () => {
    const hub: Progress = { ...base, level: 'A2', settingsRev: 3, updatedAt: '2026-03-10T08:00:00.000Z' }
    const phone: Progress = { ...base, level: 'A1', settingsRev: 2, updatedAt: '2030-01-01T00:00:00.000Z' }
    expect(mergeProgress(hub, phone).level).toBe('A2')
    expect(mergeProgress(phone, hub).level).toBe('A2')
    expect(mergeProgress(phone, hub).settingsRev).toBe(3)
  })

  it('carries review length and activities with the settings', () => {
    const hub: Progress = { ...base, reviewMinutes: 15, activities: ['cards'], settingsRev: 1 }
    expect(mergeProgress(base, hub)).toMatchObject({ reviewMinutes: 15, activities: ['cards'] })
  })
})

describe('settings defaults and activities', () => {
  it('review is 10 minutes and every activity is on by default', () => {
    const p = emptyProgress('en-it', NOW)
    expect(p.reviewMinutes).toBe(10)
    expect(p.activities).toEqual(ACTIVITIES)
  })

  it('at least one activity stays on, and an id this version does not know is ignored', () => {
    const p = emptyProgress('en-it', NOW)
    expect(setActivities(p, [], NOW)).toBe(p)
    expect(setActivities(p, ['future-thing'], NOW)).toBe(p)
    expect(setActivities(p, ['writing', 'future-thing', 'cards'], NOW).activities).toEqual(['cards', 'writing'])
  })
})

describe('ProgressSchema', () => {
  it('round-trips a progress through JSON', () => {
    let p = addWords(emptyProgress('en-it', NOW), [{ id: 'w1' }], NOW)
    p = reviewWord(p, 'w1', RATING.good, NOW, Z)
    const parsed = ProgressSchema.safeParse(JSON.parse(JSON.stringify(p)))
    expect(parsed.success && parsed.data).toEqual(p)
  })

  it('rejects a body that is not a progress, and a bad pair or time zone', () => {
    expect(ProgressSchema.safeParse({ level: 'Z9' }).success).toBe(false)
    for (const bad of ['en', 'en-fr', '../x', 'en-it-a1', 'EN-IT', '']) {
      expect(ProgressSchema.safeParse({ ...emptyProgress('en-it', NOW), pair: bad }).success, bad).toBe(false)
    }
    const base = emptyProgress('en-it', NOW)
    expect(ProgressSchema.safeParse({ ...base, reminder: { ...base.reminder, timeZone: 'Nowhere/Land' } }).success).toBe(false)
    expect(ProgressSchema.safeParse({ ...base, reminder: { ...base.reminder, locale: 'x y' } }).success).toBe(false)
  })
})

describe('shouldRemind', () => {
  const reminder = { enabled: true, time: '19:00', days: [1, 2, 3, 4, 5], timeZone: Z }
  const progress = (over: Partial<Progress> = {}): Progress => ({ ...emptyProgress('en-it', NOW), reminder, ...over })
  const evening = at('2026-03-10T19:05:00.000Z') // Tuesday

  it('fires at or after the time, on a chosen day, when nothing was practised today', () => {
    expect(shouldRemind(evening, progress(), null)).toBe(true)
    expect(shouldRemind(at('2026-03-10T18:59:00.000Z'), progress(), null)).toBe(false)
    expect(shouldRemind(at('2026-03-14T19:05:00.000Z'), progress(), null)).toBe(false)
  })

  it('skips when practised today, fires once a day, and not when off', () => {
    expect(shouldRemind(evening, completeLesson(progress(), 'l1', 1, at('2026-03-10T07:00:00.000Z'), Z), null)).toBe(false)
    expect(shouldRemind(evening, progress(), '2026-03-10')).toBe(false)
    expect(shouldRemind(evening, progress(), '2026-03-09')).toBe(true)
    expect(shouldRemind(evening, progress({ reminder: { ...reminder, enabled: false } }), null)).toBe(false)
  })

  it('reads time and weekday in the learner zone', () => {
    const berlin = progress({ reminder: { ...reminder, timeZone: 'Europe/Berlin' } })
    expect(shouldRemind(at('2026-03-10T18:30:00.000Z'), berlin, null)).toBe(true) // 19:30 local
    expect(shouldRemind(at('2026-03-10T17:30:00.000Z'), berlin, null)).toBe(false) // 18:30 local
    // Friday 23:30 UTC is already Saturday in Berlin: not a picked day.
    expect(shouldRemind(at('2026-03-13T23:30:00.000Z'), berlin, null)).toBe(false)
  })

  it('stays at the same local time across a daylight-saving change', () => {
    // Rome moves from UTC+1 to UTC+2 on 2026-03-29; the learner picked 08:00 local.
    const rome = progress({ reminder: { ...reminder, days: [0, 1, 2, 3, 4, 5, 6], time: '08:00', timeZone: 'Europe/Rome' } })
    expect(shouldRemind(at('2026-03-28T06:55:00.000Z'), rome, null)).toBe(false) // 07:55 local, winter time
    expect(shouldRemind(at('2026-03-28T07:05:00.000Z'), rome, null)).toBe(true) // 08:05 local
    expect(shouldRemind(at('2026-03-30T05:55:00.000Z'), rome, null)).toBe(false) // 07:55 local, summer time
    expect(shouldRemind(at('2026-03-30T06:05:00.000Z'), rome, null)).toBe(true) // 08:05 local
  })
})

describe('skipped exercises', () => {
  const ids = ['e1', 'e2', 'e3']
  const at = new Date('2026-05-01T10:00:00.000Z')

  it('are stored apart from done, count for finishing, and do not count as a practised day', () => {
    let p = markExerciseSkipped(emptyProgress('en-it', at), 'l1', 'e2', ids, at, 'UTC')
    expect(p.completed['l1']).toMatchObject({ done: [], skipped: ['e2'], finished: false })
    expect(p.days).toEqual([])
    p = markExerciseDone(p, 'l1', 'e1', ids, 0, at, 'UTC')
    expect(resumeIndex(p, 'l1', ids)).toBe(2)
    p = markExerciseDone(p, 'l1', 'e3', ids, 0, at, 'UTC')
    expect(p.completed['l1']).toMatchObject({ done: ['e1', 'e3'], skipped: ['e2'], finished: true })
    expect(resumeIndex(p, 'l1', ids)).toBeNull()
  })

  it('merge by union within a run and reset with a repeat', () => {
    const a = markExerciseSkipped(emptyProgress('en-it', at), 'l1', 'e1', ids, at, 'UTC')
    const b = markExerciseSkipped(emptyProgress('en-it', at), 'l1', 'e2', ids, at, 'UTC')
    expect(mergeProgress(a, b).completed['l1']?.skipped).toEqual(['e1', 'e2'])
    const done = completeLesson(a, 'l1', 0.9, at, 'UTC')
    expect(startRepeat(done, 'l1', at).completed['l1']).toMatchObject({ skipped: [], done: [], score: 0.9, finished: true })
  })
})
