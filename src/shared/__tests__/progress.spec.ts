import { describe, expect, it } from 'vitest'
import {
  ACTIVITIES,
  ProgressSchema,
  addWords,
  completeDailyBlocks,
  currentStreak,
  dayKey,
  dueCount,
  emptyProgress,
  lessonDone,
  markExercise,
  exercisesDone,
  lessonFinished,
  lessonScoreOf,
  runComplete,
  mergeLessonRecords,
  mergeProgress,
  reviewWord,
  setActivities,
  shouldRemind,
  startRepeat,
  streakOf,
  unitDone,
  type LessonRecord,
  type Progress,
} from '../progress.js'
import { RATING } from '../fsrs.js'
import { finishLesson, lessonOf } from './fixtures.js'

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
    let p = finishLesson(emptyProgress('en-it', NOW), 'l1', 0.8, NOW, Z)
    p = finishLesson(p, 'l2', 0.5, at('2026-03-10T18:00:00.000Z'), Z)
    expect(p.days).toEqual(['2026-03-10'])
    expect(currentStreak(p, NOW, Z)).toBe(1)
  })

  it('the next day extends it, a missed day restarts it', () => {
    let p = finishLesson(emptyProgress('en-it', NOW), 'l1', 1, NOW, Z)
    p = finishLesson(p, 'l2', 1, at('2026-03-11T09:00:00.000Z'), Z)
    expect(currentStreak(p, at('2026-03-11T10:00:00.000Z'), Z)).toBe(2)
    p = finishLesson(p, 'l3', 1, at('2026-03-14T09:00:00.000Z'), Z)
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
    finishLesson(p, 'l1', 1, NOW, Z)
    expect(JSON.stringify(p)).toBe(before)
  })
})

describe('a lesson, exercise by exercise', () => {
  const ids = ['e1', 'e2', 'e3']
  const lesson = lessonOf('l1', ids)
  const mark = (p: Progress, id: string, outcome: Parameters<typeof markExercise>[3]): Progress => markExercise(p, 'l1', id, outcome, NOW, Z, ids)

  it('is finished when every exercise has an outcome, and not before', () => {
    let p = mark(emptyProgress('en-it', NOW), 'e1', 'right')
    p = mark(p, 'e2', 'right')
    expect(lessonFinished(p, 'l1', ids)).toBe(false)
    expect(exercisesDone(p, 'l1', ids)).toBe(2)
    p = mark(p, 'e3', 'right')
    expect(lessonFinished(p, 'l1', ids)).toBe(true)
    expect(lessonDone(p, lesson)).toBe(true)
  })

  it('scores the whole lesson, not the sitting that finished it', () => {
    let p = mark(emptyProgress('en-it', NOW), 'e1', 'wrong')
    p = mark(p, 'e2', 'wrong')
    // a later sitting does the last exercise right: the score is 1 of 3, never 1 of 1
    p = mark(p, 'e3', 'right')
    expect(lessonScoreOf(p, 'l1', ids)).toBeCloseTo(1 / 3)
    expect(lessonDone(p, lesson)).toBe(false)
  })

  it('half on one phone and half on another is a finished lesson, whichever merges first', () => {
    const a = mark(mark(emptyProgress('en-it', NOW), 'e1', 'right'), 'e2', 'right')
    const b = mark(emptyProgress('en-it', NOW), 'e3', 'right')
    const merged = mergeProgress(a, b)
    expect(lessonFinished(merged, 'l1', ids)).toBe(true)
    expect(lessonScoreOf(merged, 'l1', ids)).toBe(1)
    expect(mergeProgress(b, a).completed).toEqual(merged.completed)
    expect(runComplete(merged.completed['l1'], ids)).toBe(true)
  })

  it('on a merge of the same run right beats wrong and any answer beats a skip', () => {
    const a = mark(mark(emptyProgress('en-it', NOW), 'e1', 'wrong'), 'e2', 'skipped')
    const b = mark(mark(emptyProgress('en-it', NOW), 'e1', 'right'), 'e2', 'ungraded')
    const outcomes = mergeProgress(a, b).completed['l1']?.outcomes
    expect(outcomes).toEqual({ e1: 'right', e2: 'ungraded' })
    expect(mergeProgress(b, a).completed['l1']?.outcomes).toEqual(outcomes)
  })

  it('skipped exercises do not block the lesson, are not scored and leave no practised day', () => {
    let p = mark(emptyProgress('en-it', NOW), 'e1', 'skipped')
    expect(p.days).toEqual([])
    p = mark(mark(p, 'e2', 'right'), 'e3', 'skipped')
    expect(lessonFinished(p, 'l1', ids)).toBe(true)
    expect(lessonScoreOf(p, 'l1', ids)).toBe(1)
  })

  it('a lesson whose graded exercises were all skipped is finished with NO score, and still counts as done', () => {
    const p = mark(mark(mark(emptyProgress('en-it', NOW), 'e1', 'skipped'), 'e2', 'ungraded'), 'e3', 'skipped')
    expect(lessonFinished(p, 'l1', ids)).toBe(true)
    expect(lessonScoreOf(p, 'l1', ids)).toBeNull()
    expect(lessonDone(p, lesson)).toBe(true)
  })

  it('a lesson with a score still has to reach the pass mark', () => {
    const p = mark(mark(mark(emptyProgress('en-it', NOW), 'e1', 'right'), 'e2', 'wrong'), 'e3', 'wrong')
    expect(lessonDone(p, lesson, 0.7)).toBe(false)
    expect(lessonDone(p, lesson, 0.3)).toBe(true)
  })

  it('repeating starts a new run and never lowers the best score or removes the completion', () => {
    let p = mark(mark(mark(emptyProgress('en-it', NOW), 'e1', 'right'), 'e2', 'right'), 'e3', 'wrong')
    p = startRepeat(p, 'l1', ids, NOW)
    expect(p.completed['l1']).toMatchObject({ run: 1, finished: true, outcomes: {} })
    expect(lessonScoreOf(p, 'l1', ids)).toBeCloseTo(2 / 3)
    p = mark(p, 'e1', 'wrong')
    expect(lessonFinished(p, 'l1', ids)).toBe(true)
    expect(lessonScoreOf(p, 'l1', ids)).toBeCloseTo(2 / 3)
    // a copy still in the old run cannot bring its outcomes back into the new one
    const stale = mark(mark(mark(emptyProgress('en-it', NOW), 'e1', 'right'), 'e2', 'right'), 'e3', 'right')
    const merged = mergeProgress(p, stale)
    expect(merged.completed['l1']?.outcomes).toEqual({ e1: 'wrong' })
    // finishing the repeat better raises the best
    p = mark(mark(p, 'e2', 'right'), 'e3', 'right')
    expect(lessonScoreOf(p, 'l1', ids)).toBeCloseTo(2 / 3)
  })

  it('a repeat of a lesson that is not complete is a resume: nothing is thrown away', () => {
    const p = mark(emptyProgress('en-it', NOW), 'e1', 'right')
    expect(startRepeat(p, 'l1', ids, NOW)).toBe(p)
  })

  it('a unit is done only when every lesson is finished at the minimum score', () => {
    const a = lessonOf('a', ['e1'])
    const b = lessonOf('b', ['e1'])
    const unit = { lessons: [a, b] }
    let p = finishLesson(emptyProgress('en-it', NOW), 'a', 0.9, NOW, Z)
    expect(unitDone(unit, p, 0.7)).toBe(false)
    p = finishLesson(p, 'b', 0.6, NOW, Z)
    expect(unitDone(unit, p, 0.7)).toBe(false)
    p = finishLesson(p, 'b', 0.7, NOW, Z)
    expect(unitDone(unit, p, 0.7)).toBe(true)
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
    const phone = reviewWord(finishLesson(base, 'l1', 0.6, NOW, Z), 'w1', RATING.good, at('2026-03-11T08:00:00.000Z'), Z)
    const hub = finishLesson(reviewWord(base, 'w1', RATING.easy, NOW, Z), 'l1', 0.9, NOW, Z)
    const merged = mergeProgress(phone, hub)
    expect(merged.completed['l1']?.best).toBe(0.9)
    expect(merged.cards['w1']?.lastReview).toBe(phone.cards['w1']?.lastReview)
  })

  describe('the best score of a lesson', () => {
    const ids = ['e1', 'e2', 'e3', 'e4', 'e5']
    const rec = (run: number, best: number | null, outcomes: LessonRecord['outcomes']): LessonRecord => ({ best, at: NOW.toISOString(), finished: run > 0, run, outcomes })
    const all = { e1: 'right', e2: 'right', e3: 'right', e4: 'wrong', e5: 'wrong' } as const

    it('of the current run is derived when it is read, never stored from a copy that may still change', () => {
      let p = emptyProgress('en-it', NOW)
      for (const id of ids.slice(0, 4)) p = markExercise(p, 'l1', id, 'right', NOW, Z, ids)
      expect(lessonScoreOf(p, 'l1', ids)).toBeNull()
      p = markExercise(p, 'l1', 'e5', 'wrong', NOW, Z, ids)
      expect(lessonScoreOf(p, 'l1', ids)).toBe(0.8)
      expect(p.completed['l1']?.best).toBeNull()
    })

    it('a partial run on a stale device never lifts it: one right answer is not 100%', () => {
      const finishedRunOne = rec(1, 0.6, { e1: 'wrong' })
      const stale = rec(0, null, { e1: 'right' })
      expect(mergeLessonRecords(finishedRunOne, stale).best).toBe(0.6)
      expect(mergeLessonRecords(stale, finishedRunOne).best).toBe(0.6)
    })

    it('a run that was completed on another device still counts, whichever side is merged first', () => {
      const repeatOnA = rec(1, 0.5, { e1: 'wrong' })
      const perfectOnB = rec(0, 1, { e1: 'right', e2: 'right' })
      expect(mergeLessonRecords(repeatOnA, perfectOnB).best).toBe(1)
      expect(mergeLessonRecords(perfectOnB, repeatOnA).best).toBe(1)
      expect(mergeLessonRecords(repeatOnA, perfectOnB).outcomes).toEqual({ e1: 'wrong' })
    })

    it('three devices give the same record in every merge order', () => {
      const a = rec(2, 0.6, { e1: 'right' })
      const b = rec(1, 0.9, { e1: 'right', e2: 'wrong' })
      const c = rec(0, null, all)
      const d = rec(0, 0.4, { e1: 'wrong' })
      const orders: readonly (readonly LessonRecord[])[] = [
        [a, b, c], [a, c, b], [b, a, c], [b, c, a], [c, a, b], [c, b, a],
        [a, b, d], [d, b, a], [b, d, a], [c, d, a], [d, a, c],
      ]
      const fold = (list: readonly LessonRecord[]): LessonRecord => list.reduce((x, y) => mergeLessonRecords(x, y))
      const first = fold([a, b, c])
      for (const order of orders.slice(0, 6)) expect(fold(order)).toEqual(first)
      expect(first.best).toBe(0.9)
      const second = fold([a, b, d])
      for (const order of [[a, b, d], [d, b, a], [b, d, a]]) expect(fold(order)).toEqual(second)
      expect(fold([c, d, a])).toEqual(fold([d, a, c]))
      expect(first.run).toBe(2)
    })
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
    expect(shouldRemind(evening, finishLesson(progress(), 'l1', 1, at('2026-03-10T07:00:00.000Z'), Z), null)).toBe(false)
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
