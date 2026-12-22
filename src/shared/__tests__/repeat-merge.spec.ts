import { describe, expect, it } from 'vitest'
import { emptyProgress, lessonScoreOf, markExercise, mergeLessonRecords, mergeProgress, mergeReviewToday, recordReviewMinutes, reviewMinutesOn, startRepeat, type LessonRecord, type Progress } from '../progress.js'

const NOW = new Date('2026-03-10T08:00:00.000Z')
const IDS = ['a', 'b', 'c', 'd']
const base = (): Progress => emptyProgress('en-it', NOW)
const mark = (p: Progress, id: string, outcome: 'right' | 'wrong', at: Date = NOW): Progress => markExercise(p, 'l1', id, outcome, at, 'UTC', IDS)

/** Device A did a, b right; B did c, d right (together run 0 scored 1.0); C did all four (25%) and started a repeat. */
function devices(): { readonly a: Progress; readonly b: Progress; readonly c: Progress } {
  const a = mark(mark(base(), 'a', 'right'), 'b', 'right')
  const b = mark(mark(base(), 'c', 'right'), 'd', 'right')
  const done = mark(mark(mark(mark(base(), 'a', 'right'), 'b', 'wrong'), 'c', 'wrong'), 'd', 'wrong')
  const c = startRepeat(done, 'l1', IDS, new Date('2026-03-11T08:00:00.000Z'))
  return { a, b, c }
}

const bestOf = (p: Progress): number | null => lessonScoreOf(p, 'l1', IDS)
const permutations = <T,>(items: readonly T[]): T[][] => (items.length <= 1 ? [[...items]] : items.flatMap((item, i) => permutations([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [item, ...rest])))

describe('a lesson repeated on one device while the halves of its first run are on two others', () => {
  it('scores 1.0 whatever order the three copies meet in', () => {
    const { a, b, c } = devices()
    for (const order of permutations([a, b, c])) {
      const [x, y, z] = order
      if (x === undefined || y === undefined || z === undefined) throw new Error('three copies')
      expect(bestOf(mergeProgress(mergeProgress(x, y), z))).toBe(1)
      expect(bestOf(mergeProgress(x, mergeProgress(y, z)))).toBe(1)
    }
  })

  it('gives the same record in every order, and the same again when updates arrive twice', () => {
    const { a, b, c } = devices()
    const records = permutations([a, b, c]).map(([x, y, z]) => {
      if (x === undefined || y === undefined || z === undefined) throw new Error('three copies')
      const once = mergeProgress(mergeProgress(x, y), z)
      const twice = mergeProgress(mergeProgress(mergeProgress(once, x), z), y)
      expect(JSON.stringify(twice.completed['l1'])).toBe(JSON.stringify(once.completed['l1']))
      return JSON.stringify(once.completed['l1'])
    })
    expect(new Set(records).size).toBe(1)
    const sample = mergeProgress(mergeProgress(a, b), c).completed['l1']
    expect(sample?.run).toBe(1)
    expect(sample?.finished).toBe(true)
  })

  it('keeps the earlier run whole, so the half that arrives later still counts', () => {
    const { a, b, c } = devices()
    const early = mergeProgress(c, a).completed['l1']
    expect(early?.earlier?.[0]?.outcomes).toEqual({ a: 'right', b: 'right', c: 'wrong', d: 'wrong' })
    const whole = mergeProgress(mergeProgress(c, a), b)
    expect(whole.completed['l1']?.earlier?.[0]?.outcomes).toEqual({ a: 'right', b: 'right', c: 'right', d: 'right' })
    expect(bestOf(whole)).toBe(1)
  })
})

describe('the review minutes of the day', () => {
  const a = recordReviewMinutes(base(), '2026-03-10', 'phone', 5, NOW)
  const b = recordReviewMinutes(base(), '2026-03-10', 'tablet', 5, NOW)

  it('two devices with 5 minutes each give 10, in either order and when delivered twice', () => {
    for (const merged of [mergeProgress(a, b), mergeProgress(b, a), mergeProgress(mergeProgress(a, b), a)]) {
      expect(reviewMinutesOn(merged, '2026-03-10')).toBe(10)
    }
  })

  it('a device only raises its own entry, and another day counts for nothing', () => {
    const more = recordReviewMinutes(a, '2026-03-10', 'phone', 8, NOW)
    expect(reviewMinutesOn(mergeProgress(more, b), '2026-03-10')).toBe(13)
    expect(reviewMinutesOn(mergeProgress(a, recordReviewMinutes(base(), '2026-03-10', 'phone', 3, NOW)), '2026-03-10')).toBe(5)
    expect(reviewMinutesOn(a, '2026-03-11')).toBe(0)
  })

  it('keeps only the latest day', () => {
    expect(mergeReviewToday({ day: '2026-03-09', byDevice: { phone: 9 } }, { day: '2026-03-10', byDevice: { tablet: 2 } })).toEqual({ day: '2026-03-10', byDevice: { tablet: 2 } })
  })
})

describe('a phone that shows fewer exercises than another, merged with it', () => {
  const AT = NOW.toISOString()
  const wrong3 = { a: 'wrong', b: 'wrong', c: 'wrong' } as const
  /** The phone showing 3 of the lesson's 4 exercises: run 0 was done whole (3 of 3, all right), runs 1 and 2 were done badly, run 3 is under way. */
  const fewer: LessonRecord = {
    best: null,
    at: AT,
    finished: true,
    run: 3,
    size: 3,
    outcomes: { a: 'wrong' },
    earlier: [
      { run: 2, outcomes: wrong3 },
      { run: 1, outcomes: wrong3 },
      { run: 0, outcomes: { a: 'right', b: 'right', c: 'right' } },
    ],
  }
  /** The phone showing all 4, which only holds the current run (4): run 0 falls out of the window when the two meet. */
  const more: LessonRecord = { best: null, at: AT, finished: true, run: 4, size: 4, outcomes: { a: 'right' } }
  /** A third copy that knows nothing of run 0. */
  const third: LessonRecord = { best: null, at: AT, finished: true, run: 4, size: 4, outcomes: { b: 'right' } }

  it('keeps the score of a run it finished, when that run is pushed out of the window by the other phone', () => {
    expect(mergeLessonRecords(fewer, more).best).toBe(1)
    expect(mergeLessonRecords(more, fewer).best).toBe(1)
  })

  it('gives the same record whatever order three copies meet in', () => {
    const all = [fewer, more, third]
    const results = permutations(all).map(([x, y, z]) => {
      if (x === undefined || y === undefined || z === undefined) throw new Error('three copies')
      return [JSON.stringify(mergeLessonRecords(mergeLessonRecords(x, y), z)), JSON.stringify(mergeLessonRecords(x, mergeLessonRecords(y, z)))]
    })
    expect(new Set(results.flat()).size).toBe(1)
    expect(mergeLessonRecords(mergeLessonRecords(fewer, more), third).best).toBe(1)
  })

  it('does not call a run whole that the phone which wrote it did not finish', () => {
    const partial: LessonRecord = { ...fewer, earlier: [{ run: 2, outcomes: wrong3 }, { run: 1, outcomes: wrong3 }, { run: 0, outcomes: { a: 'right', b: 'right' } }] }
    expect(mergeLessonRecords(partial, more).best).toBeNull()
  })
})
