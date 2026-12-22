import { describe, expect, it } from 'vitest'
import { mergeLessonRecords, MAX_EARLIER_RUNS, type LessonOutcome, type LessonRecord } from '../progress.js'

const IDS = ['a', 'b', 'c', 'd']
const OUTCOMES: readonly LessonOutcome[] = ['right', 'wrong', 'ungraded', 'skipped']

/** A small seeded generator, so a failure names its seed. */
function rng(seed: number): () => number {
  let x = seed >>> 0
  return () => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0
    return x / 2 ** 32
  }
}

/** One device's record: its own facts "run N, exercise E ended so", the highest run current, the others earlier. */
function device(next: () => number): LessonRecord {
  const runs = new Map<number, Record<string, LessonOutcome>>()
  const facts = 1 + Math.floor(next() * 8)
  for (let i = 0; i < facts; i++) {
    const run = Math.floor(next() * (MAX_EARLIER_RUNS + 1))
    const outcome = OUTCOMES[Math.floor(next() * OUTCOMES.length)] ?? 'right'
    runs.set(run, { ...(runs.get(run) ?? {}), [IDS[Math.floor(next() * IDS.length)] ?? 'a']: outcome })
  }
  const top = Math.max(...runs.keys())
  const earlier = [...runs].filter(([run]) => run < top).toSorted(([x], [y]) => y - x).map(([run, outcomes]) => ({ run, outcomes }))
  return { best: null, at: '2026-03-10T08:00:00.000Z', finished: false, run: top, outcomes: runs.get(top) ?? {}, size: IDS.length, ...(earlier.length === 0 ? {} : { earlier }) }
}

const orders = <T,>(items: readonly T[]): T[][] => (items.length <= 1 ? [[...items]] : items.flatMap((item, i) => orders([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [item, ...rest])))
const key = (r: LessonRecord): string => JSON.stringify(r)

const rec = (run: number, outcomes: Record<string, LessonOutcome>, extra: Partial<LessonRecord> = {}): LessonRecord => ({ best: null, at: '2026-03-10T08:00:00.000Z', finished: false, run, outcomes, size: IDS.length, ...extra })

describe('differing answers for one exercise', () => {
  it('score the same whichever two devices meet first', () => {
    const one = rec(1, { a: 'ungraded', b: 'right' }, { earlier: [{ run: 0, outcomes: { a: 'ungraded', b: 'right' } }] })
    const two = rec(1, { a: 'right', c: 'right', d: 'right' }, { earlier: [{ run: 0, outcomes: { a: 'right', c: 'right', d: 'right' } }] })
    const zero = rec(1, { a: 'wrong' }, { earlier: [{ run: 0, outcomes: { a: 'wrong' } }] })
    const early = mergeLessonRecords(mergeLessonRecords(one, two), zero)
    const late = mergeLessonRecords(one, mergeLessonRecords(two, zero))
    const other = mergeLessonRecords(mergeLessonRecords(zero, one), two)
    expect(key(early)).toBe(key(late))
    expect(key(other)).toBe(key(early))
  })
})

describe('a lesson record merged from three devices', () => {
  it('is the same whatever the order, the grouping and the repeats, over many random cases', () => {
    let differing = 0
    for (let seed = 1; seed <= 3000; seed++) {
      const next = rng(seed)
      const devices = [device(next), device(next), device(next)]
      const results = new Set<string>()
      for (const order of orders(devices)) {
        const [x, y, z] = order
        if (x === undefined || y === undefined || z === undefined) throw new Error('three devices')
        const left = mergeLessonRecords(mergeLessonRecords(x, y), z)
        results.add(key(left))
        results.add(key(mergeLessonRecords(x, mergeLessonRecords(y, z))))
        // every update delivered twice, and the whole again
        results.add(key(mergeLessonRecords(mergeLessonRecords(mergeLessonRecords(left, x), z), y)))
      }
      if (results.size !== 1) differing += 1
    }
    expect(differing).toBe(0)
  })
})
