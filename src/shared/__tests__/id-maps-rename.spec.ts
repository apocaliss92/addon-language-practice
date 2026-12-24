import { afterEach, describe, expect, it } from 'vitest'
import { applyIdMap, applyIdMapToOps, registerIdMap } from '../id-maps.js'
import { emptyProgress, lessonScoreOf, mergeLessonRecords, type LessonRecord, type Progress, type StoredCard } from '../progress.js'
import type { ProgressOp } from '../progress-ops.js'
import { runSync, withCurrentIds, type SyncPort, type SyncState } from '../sync.js'

const PAIR = 'it-de'
const NOW = new Date('2026-03-10T08:00:00.000Z')
const AT = NOW.toISOString()
const card = (stability: number): StoredCard => ({ due: AT, stability, difficulty: 5, reps: 3, lapses: 0, lastReview: AT, state: 'review' })
let counter = 0
const newId = (): string => `n${(counter += 1)}`

const MAP = { schemaVersion: 2 as const, pair: PAIR, words: {}, lessons: { 'old-l': 'new-l' }, exercises: { 'old-a': 'new-a', 'old-b': 'new-a', 'old-c': 'new-c' }, renames: { 'old-w': 'new-w' } }
afterEach(() => registerIdMap(PAIR, null))

const record = (over: Partial<LessonRecord>): LessonRecord => ({ best: null, at: AT, finished: false, run: 0, outcomes: {}, ...over })
const withLesson = (lessonId: string, r: LessonRecord, cards: Record<string, StoredCard> = {}): Progress => ({ ...emptyProgress(PAIR, NOW), completed: { [lessonId]: r }, cards })

describe('a record under the new ids', () => {
  it('renames the current run and every earlier run, and keeps the stronger answer of two old exercises that become one', () => {
    const r = record({ run: 3, outcomes: { 'old-b': 'right', 'old-a': 'wrong' }, earlier: [{ run: 2, outcomes: { 'old-a': 'right', 'old-c': 'wrong' } }, { run: 1, outcomes: { 'old-c': 'right' } }] })
    const moved = applyIdMap(withLesson('old-l', r), MAP).completed['new-l']
    expect(moved?.outcomes).toEqual({ 'new-a': 'right' })
    expect(moved?.earlier).toEqual([{ run: 2, outcomes: { 'new-a': 'right', 'new-c': 'wrong' } }, { run: 1, outcomes: { 'new-c': 'right' } }])
  })

  it('merges two old lessons that become one without losing either side, in either order', () => {
    const map = { ...MAP, lessons: { 'old-l': 'new-l', 'old-m': 'new-l' } }
    const one = record({ run: 1, outcomes: { 'old-a': 'right' }, earlier: [{ run: 0, outcomes: { 'old-c': 'wrong' } }] })
    const two = record({ run: 1, outcomes: { 'old-c': 'right' }, earlier: [{ run: 0, outcomes: { 'old-a': 'wrong' } }] })
    const ab = applyIdMap({ ...emptyProgress(PAIR, NOW), completed: { 'old-l': one, 'old-m': two } }, map).completed['new-l']
    const ba = applyIdMap({ ...emptyProgress(PAIR, NOW), completed: { 'old-m': two, 'old-l': one } }, map).completed['new-l']
    expect(ab).toEqual(ba)
    expect(ab?.outcomes).toEqual({ 'new-a': 'right', 'new-c': 'right' })
    expect(ab?.earlier?.[0]?.outcomes).toEqual({ 'new-a': 'wrong', 'new-c': 'wrong' })
  })

  it('reads the score of a lesson finished in the old content through its earlier runs', () => {
    const map = { ...MAP, exercises: { 'old-a': 'new-l-a', 'old-c': 'new-l-c' }, lessons: { 'old-l': 'new-l' } }
    const r = record({ run: 1, outcomes: { 'old-a': 'right', 'old-c': 'wrong' }, earlier: [{ run: 0, outcomes: { 'old-a': 'right', 'old-c': 'right' } }] })
    const moved = applyIdMap(withLesson('old-l', r), map)
    expect(moved.completed['new-l']?.finished).toBe(true)
    expect(lessonScoreOf(moved, 'new-l', ['new-l-a', 'new-l-c'])).toBe(1)
  })

  it('applying the map twice changes nothing', () => {
    const r = record({ run: 3, outcomes: { 'old-a': 'right' }, earlier: [{ run: 2, outcomes: { 'old-c': 'wrong' } }] })
    const once = applyIdMap(withLesson('old-l', r, { 'old-w:recognise': card(5) }), MAP)
    expect(applyIdMap(once, MAP)).toEqual(once)
    expect(Object.keys(once.cards)).toEqual(['new-w:recognise'])
  })
})

describe('the queue under the new ids', () => {
  const ops: ProgressOp[] = [
    { op: 'lesson', id: 'a', lessonId: 'old-l', record: record({ run: 1, outcomes: { 'old-a': 'right' }, earlier: [{ run: 0, outcomes: { 'old-c': 'wrong' } }] }) },
    { op: 'cards', id: 'b', cards: { 'old-w:recognise': card(4) } },
  ]

  it('renames a lesson op in every run and a cards op by its item', () => {
    const [lesson, cards] = applyIdMapToOps(ops, MAP)
    expect(lesson).toMatchObject({ op: 'lesson', lessonId: 'new-l', record: { outcomes: { 'new-a': 'right' }, earlier: [{ run: 0, outcomes: { 'new-c': 'wrong' } }] } })
    expect(cards).toMatchObject({ op: 'cards', cards: { 'new-w:recognise': { stability: 4 } } })
  })
})

describe('a phone that held the old ids before the map arrived', () => {
  const stateOld = (): SyncState => ({
    progress: { ...withLesson('old-l', record({ run: 1, outcomes: { 'old-a': 'right' } }), { 'old-w:recognise': card(9) }), rev: 4 },
    outbox: [{ op: 'lesson', id: 'q1', lessonId: 'old-l', record: record({ run: 1, outcomes: { 'old-a': 'right' } }) }],
  })
  const port = (fetched: { progress: Progress | null; notModified: boolean }, sent: ProgressOp[] = []): SyncPort => ({
    fetch: async () => fetched,
    send: async (_pair, batch) => {
      sent.push(...batch)
      return { rev: 5, applied: batch.length, settings: emptyProgress(PAIR, NOW), words: {}, notes: {} }
    },
  })
  const ids = (p: Progress): string[] => [...Object.keys(p.completed), ...Object.keys(p.cards)].toSorted()

  it('moves the document and the queue when the hub says notModified', async () => {
    registerIdMap(PAIR, MAP)
    const sent: ProgressOp[] = []
    const out = await runSync(stateOld(), port({ progress: null, notModified: true }, sent), newId, NOW)
    expect(ids(out.state.progress)).toEqual(['new-l', 'new-w:recognise'])
    expect(sent.map((o) => (o.op === 'lesson' ? o.lessonId : o.op))).toEqual(['new-l'])
  })

  it('does not bring the old ids back from a hub document already on the new ones', async () => {
    registerIdMap(PAIR, MAP)
    const hubDoc: Progress = { ...withLesson('new-l', record({ run: 1, outcomes: { 'new-a': 'right' } }), { 'new-w:recognise': card(9) }), rev: 7 }
    const out = await runSync(stateOld(), port({ progress: hubDoc, notModified: false }), newId, NOW)
    expect(ids(out.state.progress)).toEqual(['new-l', 'new-w:recognise'])
  })

  it('moves the old ids the hub still holds', async () => {
    registerIdMap(PAIR, MAP)
    const hubOld: Progress = { ...withLesson('old-l', record({ run: 1, outcomes: { 'old-c': 'wrong' } })), rev: 7 }
    const out = await runSync(stateOld(), port({ progress: hubOld, notModified: false }), newId, NOW)
    expect(ids(out.state.progress)).toEqual(['new-l', 'new-w:recognise'])
  })

  it('is a no-op the second time: the same state comes back', () => {
    registerIdMap(PAIR, MAP)
    const once = withCurrentIds(stateOld(), newId)
    expect(once).not.toBe(stateOld())
    expect(withCurrentIds(once, newId)).toBe(once)
  })

  it('leaves a pair without a map alone', () => {
    const s = stateOld()
    expect(withCurrentIds(s, newId)).toBe(s)
  })
})

describe('the merge stays order-independent after a rename', () => {
  it('merging renamed records either way gives one result', () => {
    const a = applyIdMap(withLesson('old-l', record({ run: 2, outcomes: { 'old-a': 'right' } })), MAP).completed['new-l']
    const b = applyIdMap(withLesson('old-l', record({ run: 2, outcomes: { 'old-c': 'wrong' }, earlier: [{ run: 1, outcomes: { 'old-a': 'wrong' } }] })), MAP).completed['new-l']
    if (a === undefined || b === undefined) throw new Error('moved')
    expect(mergeLessonRecords(a, b)).toEqual(mergeLessonRecords(b, a))
  })
})
