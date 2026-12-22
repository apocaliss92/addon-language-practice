import { describe, expect, it } from 'vitest'
import { answerEntry, capMistakes, legacyMistakes, MAX_MISTAKES, mergeMistakes, MISTAKE_TEXT_LENGTH, standingMistake, type Mistake } from '../mistakes.js'
import { completeReview, emptyProgress, markExercise, mergeProgress, recordAnswer, type Progress } from '../progress.js'

const ZONE = 'UTC'
const at = (n: number): Date => new Date(Date.UTC(2026, 11, 1, 10, 0, n))
const next = (n: number): Date => new Date(Date.UTC(2026, 11, 2 + n, 10, 0, 0))
const start = (): Progress => emptyProgress('en-it', at(0))
const answer = (p: Progress, outcome: 'right' | 'wrong', when: Date, shown: string | null = null): Progress => recordAnswer(p, 'ex1', outcome, shown, when, ZONE)
const open = (p: Progress, today = '2099-01-01'): boolean => standingMistake(p, 'ex1', today)

describe('a mistake leaves after two right answers in a row', () => {
  it('stays after wrong then right on the same day', () => {
    const p = answer(answer(start(), 'wrong', at(1)), 'right', at(2))
    expect(open(p)).toBe(true)
  })

  it('leaves after right, right', () => {
    const p = answer(answer(answer(start(), 'wrong', at(1)), 'right', at(2)), 'right', at(3))
    expect(open(p)).toBe(false)
  })

  it('right, wrong, right stays (a wrong answer starts the count again)', () => {
    const p = answer(answer(answer(answer(start(), 'wrong', at(1)), 'right', at(2)), 'wrong', at(3)), 'right', at(4))
    expect(open(p)).toBe(true)
    expect(p.mistakes['ex1']?.rights).toBe(1)
  })

  it('the order is the real order of the answers, not the order of their text', () => {
    const p = answer(answer(start(), 'wrong', at(5)), 'right', at(6))
    expect(p.mistakes['ex1']?.rights).toBe(1)
    expect(open(p)).toBe(true)
  })

  it('a right answer to an exercise that was never wrong stores nothing', () => {
    expect(answer(start(), 'right', at(1)).mistakes).toEqual({})
  })

  it('ungraded and skipped answers never touch it', () => {
    const wrong = answer(start(), 'wrong', at(1))
    expect(recordAnswer(wrong, 'ex1', 'ungraded', null, at(2), ZONE)).toBe(wrong)
    expect(recordAnswer(wrong, 'ex1', 'skipped', null, at(2), ZONE)).toBe(wrong)
  })

  it('two wrong answers in the same millisecond still order after each other', () => {
    const p = answer(answer(start(), 'wrong', at(1)), 'wrong', at(1))
    expect(Date.parse(p.mistakes['ex1']?.at ?? '')).toBeGreaterThan(at(1).getTime())
  })
})

describe('more than 50 answers in one day lose no mistake', () => {
  it('keeps every mistake while the day marker list is cut', () => {
    let p = start()
    for (let i = 0; i < 120; i++) p = recordAnswer(p, `e${i}`, 'wrong', null, at(i), ZONE)
    for (let i = 0; i < 120; i++) p = completeReview(p, '2026-12-01', [`w1/e${i}`], at(i))
    expect(Object.keys(p.daily['2026-12-01'] ?? []).length).toBeLessThanOrEqual(50)
    expect(Object.values(p.mistakes).filter((m) => m.rights < 2)).toHaveLength(120)
  })
})

describe('the wrong answer that was shown', () => {
  it('is kept, cut to its stated length, and dropped once the mistake is gone', () => {
    const long = 'x'.repeat(MISTAKE_TEXT_LENGTH + 40)
    let p = answer(start(), 'wrong', at(1), long)
    expect(p.mistakes['ex1']?.wrong).toHaveLength(MISTAKE_TEXT_LENGTH)
    p = answer(answer(p, 'right', at(2)), 'right', at(3))
    expect(p.mistakes['ex1']?.wrong).toBe('')
  })
})

describe('two phones', () => {
  const entry = (over: Partial<Mistake>): Mistake => ({ wrong: 'a', at: at(1).toISOString(), day: '2026-12-01', last: '2026-12-01', rights: 0, wasOpen: false, ...over })

  it('the later wrong answer wins as a whole', () => {
    const a = { x: entry({ rights: 2, wrong: '' }) }
    const b = { x: entry({ at: at(9).toISOString(), wrong: 'b', rights: 0 }) }
    expect(mergeMistakes(a, b)['x']).toEqual(b.x)
    expect(mergeMistakes(b, a)['x']).toEqual(b.x)
  })

  it('the same wrong answer keeps the right answers either phone saw', () => {
    const a = { x: entry({ rights: 1, last: '2026-12-02' }) }
    const b = { x: entry({ rights: 0 }) }
    expect(mergeMistakes(a, b)['x']?.rights).toBe(1)
    expect(mergeMistakes(b, a)).toEqual(mergeMistakes(a, b))
  })

  it('is commutative, associative and idempotent', () => {
    const a = { x: entry({ rights: 1 }), y: entry({ at: at(3).toISOString() }) }
    const b = { x: entry({ at: at(4).toISOString() }), z: entry({}) }
    const c = { y: entry({ at: at(3).toISOString(), rights: 2, wrong: '' }), z: entry({ rights: 1 }) }
    expect(mergeMistakes(a, b)).toEqual(mergeMistakes(b, a))
    expect(mergeMistakes(mergeMistakes(a, b), c)).toEqual(mergeMistakes(a, mergeMistakes(b, c)))
    expect(mergeMistakes(a, a)).toEqual(a)
  })

  it('mergeProgress merges them', () => {
    const a = answer(start(), 'wrong', at(1))
    const b = answer(answer(a, 'right', at(2)), 'right', at(3))
    expect(open(mergeProgress(a, b))).toBe(false)
    expect(mergeProgress(a, b).mistakes).toEqual(mergeProgress(b, a).mistakes)
  })

  it('is bounded: resolved ones go first, then the oldest, by a total order', () => {
    const many: Record<string, Mistake> = {}
    for (let i = 0; i < MAX_MISTAKES + 30; i++) many[`e${String(i).padStart(4, '0')}`] = entry({ at: new Date(Date.UTC(2026, 0, 1, 0, 0, i)).toISOString(), rights: i < 10 ? 2 : 0, wrong: i < 10 ? '' : 'a' })
    const kept = capMistakes(many)
    expect(Object.keys(kept)).toHaveLength(MAX_MISTAKES)
    expect(kept['e0000']).toBeUndefined()
    expect(kept[`e${String(MAX_MISTAKES + 29).padStart(4, '0')}`]).toBeDefined()
    expect(capMistakes(Object.fromEntries(Object.entries(many).toReversed()))).toEqual(kept)
  })
})

describe('seeding from the markers an older app wrote', () => {
  it('a w marker is a mistake, with no stored entry needed', () => {
    const p = completeReview(start(), '2026-12-01', ['w1/ex1'], at(1))
    expect(legacyMistakes(p, null).get('ex1')?.rights).toBe(0)
    expect(open(p)).toBe(true)
  })

  it('a later r marker clears it, an older one does not', () => {
    const cleared = completeReview(completeReview(start(), '2026-12-01', ['w1/ex1'], at(1)), '2026-12-02', ['r1/ex1'], at(2))
    expect(open(cleared)).toBe(false)
    const stays = completeReview(completeReview(start(), '2026-12-02', ['w1/ex1'], at(1)), '2026-12-01', ['r1/ex1'], at(2))
    expect(open(stays)).toBe(true)
  })

  it('a wrong lesson answer is a mistake', () => {
    const p = markExercise(start(), 'l1', 'ex1', 'wrong', at(1), ZONE, ['ex1'])
    expect(open(p)).toBe(true)
    expect(p.mistakes['ex1']?.rights).toBe(0)
  })

  it('the first right answer after a legacy mistake counts one, the second clears it', () => {
    const seeded = completeReview(start(), '2026-12-01', ['w1/ex1'], at(1))
    const one = answer(seeded, 'right', at(2))
    expect(open(one)).toBe(true)
    expect(open(answer(one, 'right', at(3)))).toBe(false)
  })

  it('a stored entry outranks the markers, so a mistake that was cleared stays cleared', () => {
    const seeded = completeReview(start(), '2026-12-01', ['w1/ex1'], at(1))
    expect(open(answer(answer(seeded, 'right', at(2)), 'right', at(3)))).toBe(false)
  })
})

describe('the day plan does not move while it is being done', () => {
  it('an exercise cleared today was still a mistake when the day began', () => {
    const p = answer(answer(answer(start(), 'wrong', next(-1)), 'right', next(0)), 'right', new Date(next(0).getTime() + 1000))
    expect(standingMistake(p, 'ex1', '2026-12-02')).toBe(true)
    expect(standingMistake(p, 'ex1', '2026-12-03')).toBe(false)
  })

  it('an exercise that goes wrong today was not a mistake when the day began', () => {
    const p = answer(start(), 'wrong', next(0))
    expect(standingMistake(p, 'ex1', '2026-12-02')).toBe(false)
    expect(standingMistake(p, 'ex1', '2026-12-03')).toBe(true)
  })
})

describe('answerEntry', () => {
  it('a wrong answer on an open mistake keeps the day it was open from', () => {
    const first = answerEntry(null, 'wrong', 'a', at(1), '2026-12-01')
    const again = answerEntry(first, 'wrong', 'b', at(2), '2026-12-01')
    expect(again?.wasOpen).toBe(first?.wasOpen)
    expect(again?.wrong).toBe('b')
  })
})
