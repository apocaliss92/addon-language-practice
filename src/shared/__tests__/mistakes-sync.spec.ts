import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { applyIdMap, idMapOf, loadIdMaps } from '../id-maps.js'
import { assemble, keysOf, layoutOf, valuesToWrite } from '../layout.js'
import { applyOps, clampOp, diffOps, type ProgressOp } from '../progress-ops.js'
import { readProgress } from '../progress-read.js'
import { emptyProgress, recordAnswer, type Progress } from '../progress.js'
import { coalesceOutbox } from '../sync.js'

const NOW = new Date('2026-12-01T10:00:00.000Z')
const later = (s: number): Date => new Date(NOW.getTime() + s * 1000)
const wrong = (p: Progress, id: string, s: number): Progress => recordAnswer(p, id, 'wrong', 'shown', later(s), 'UTC')
const ids = (): (() => string) => {
  let n = 0
  return () => `op-${(n += 1)}`
}

describe('the mistakes list in sync', () => {
  const base = emptyProgress('en-it', NOW)

  it('a change travels as a mistakes op that rebuilds it on the hub', () => {
    const after = wrong(wrong(base, 'a', 1), 'b', 2)
    const ops = diffOps(base, after, ids())
    expect(ops.filter((op) => op.op === 'mistakes')).toHaveLength(1)
    const hub = applyOps(base, ops, [], later(10)).progress
    expect(hub.mistakes).toEqual(after.mistakes)
  })

  it('a retry changes nothing; only the changed entries travel', () => {
    const one = wrong(base, 'a', 1)
    const two = wrong(one, 'b', 2)
    const ops = diffOps(one, two, ids())
    const op = ops.find((o) => o.op === 'mistakes')
    expect(op?.op === 'mistakes' ? Object.keys(op.entries) : []).toEqual(['b'])
  })

  it('the outbox keeps the merged last state, one entry per exercise', () => {
    const a: ProgressOp = { op: 'mistakes', id: 'x', entries: wrong(base, 'a', 1).mistakes }
    const b: ProgressOp = { op: 'mistakes', id: 'y', entries: wrong(base, 'a', 5).mistakes }
    const out = coalesceOutbox([a, b], ids())
    expect(out).toHaveLength(1)
    const op = out[0]
    expect(op?.op === 'mistakes' ? op.entries['a']?.at : '').toBe(later(5).toISOString())
  })

  it('an entry from the future is brought back to today', () => {
    const entry = wrong(base, 'a', 1).mistakes['a']
    if (entry === undefined) throw new Error('no entry')
    const op = clampOp({ op: 'mistakes', id: 'f', entries: { a: { ...entry, day: '2099-01-01', last: '2099-01-01' } } }, NOW)
    expect(op?.op === 'mistakes' ? op.entries['a']?.day : '').toBe('2026-12-01')
  })

  it('a document written before the list existed reads with none', () => {
    const { mistakes: _m, ...old } = base
    const read = readProgress(old, 'en-it', NOW)
    expect(read?.progress.mistakes).toEqual({})
    expect(read?.dropped).toEqual([])
  })

  it('a damaged entry is dropped on its own and named', () => {
    const good = wrong(base, 'a', 1).mistakes['a']
    const read = readProgress({ ...base, mistakes: { a: good, b: { rights: 'x' } } }, 'en-it', NOW)
    expect(Object.keys(read?.progress.mistakes ?? {})).toEqual(['a'])
    expect(read?.dropped).toEqual([{ part: 'mistakes', count: 1 }])
  })
})

describe('the mistakes list at rest', () => {
  const answered = wrong(emptyProgress('en-it', NOW), 'a', 1)

  it('has a value of its own and the head does not carry it', () => {
    const layout = layoutOf(answered)
    expect(layout.mistakes).not.toBeNull()
    expect(layout.head).not.toContain('"wrong"')
  })

  it('an answer that changes only the mistakes writes that value and the head, not a shard', () => {
    const writes = valuesToWrite(emptyProgress('en-it', NOW), answered)
    expect([...writes.keys()].sort()).toEqual([keysOf('en-it').head, keysOf('en-it').mistakes].sort())
  })

  it('reads back whole, and an unreadable value is dropped and named', () => {
    const layout = layoutOf(answered)
    expect(assemble('en-it', { head: layout.head, cards: [], lessons: [], mistakes: layout.mistakes, words: null, notes: null, stories: null }, NOW, 'UTC')?.progress.mistakes).toEqual(answered.mistakes)
    const broken = assemble('en-it', { head: layout.head, cards: [], lessons: [], mistakes: '{nope', words: null, notes: null, stories: null }, NOW, 'UTC')
    expect(broken?.dropped).toEqual([{ part: 'mistakes', count: 1 }])
  })

  it('is bounded well below the 256 KB a value may have, at the longest ids and texts', () => {
    let p = emptyProgress('en-it', NOW)
    for (let i = 0; i < 400; i++) p = recordAnswer(p, `${'x'.repeat(95)}${String(i).padStart(5, '0')}`, 'wrong', 'y'.repeat(200), later(i), 'UTC')
    const text = layoutOf(p).mistakes ?? ''
    expect(Object.keys(p.mistakes)).toHaveLength(200)
    expect(text.length).toBeLessThan(80 * 1024)
  })
})

describe('the mistakes list under moved ids', () => {
  beforeAll(async () => {
    const content = join(import.meta.dirname, '..', '..', '..', 'content')
    await loadIdMaps(['en-it'], async (path) => readFileSync(join(content, path), 'utf8'))
  })

  it('follows the exercise to its new id', () => {
    const map = idMapOf('en-it')
    const p = wrong(emptyProgress('en-it', NOW), 'a1-l1-e2', 1)
    const moved = applyIdMap(p, map)
    expect(Object.keys(moved.mistakes)).toEqual(['greetings-name'])
  })
})
