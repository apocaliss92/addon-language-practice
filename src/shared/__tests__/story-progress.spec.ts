import { describe, expect, it } from 'vitest'
import { assemble, keysOf, layoutOf, valuesToWrite } from '../layout.js'
import { MAX_STORIES_PER_OP, ProgressOpSchema, applyOps, diffOps, type ProgressOp } from '../progress-ops.js'
import { readProgress } from '../progress-read.js'
import { emptyProgress, mergeProgress, type Progress } from '../progress.js'
import { coalesceOutbox } from '../sync.js'
import { MAX_STORIES, capStories, isStoryRead, mergeStory, placeInStory, readStoryChapter, type StoryRecord } from '../story-progress.js'

const NOW = new Date('2026-12-01T10:00:00.000Z')
const later = (s: number): Date => new Date(NOW.getTime() + s * 1000)
const base = emptyProgress('it-de', NOW)
const ids = (): (() => string) => {
  let n = 0
  return () => `op-${(n += 1)}`
}
const at = (p: Progress, chapter: string, paragraph: number, s: number): Progress => placeInStory(p, 'der-brief', { chapter, paragraph }, later(s))

describe('the place in a story', () => {
  it('moves with the reader, and writes nothing when it did not move', () => {
    const one = at(base, 'der-brief-eins', 2, 1)
    expect(one.stories['der-brief']).toEqual({ read: [], chapter: 'der-brief-eins', paragraph: 2, at: later(1).toISOString() })
    expect(at(one, 'der-brief-eins', 2, 9)).toBe(one)
  })

  it('a chapter read to the end stays read when an earlier one is opened again', () => {
    const read = readStoryChapter(at(base, 'der-brief-eins', 5, 1), 'der-brief', 'der-brief-eins', 'der-brief-zwei', later(2))
    expect(read.stories['der-brief']).toMatchObject({ read: ['der-brief-eins'], chapter: 'der-brief-zwei', paragraph: 0 })
    expect(at(read, 'der-brief-eins', 1, 3).stories['der-brief']?.read).toEqual(['der-brief-eins'])
  })

  it('a story is read when all its chapters are', () => {
    const one = readStoryChapter(base, 'der-brief', 'a', 'b', later(1))
    expect(isStoryRead(one.stories['der-brief'], ['a', 'b'])).toBe(false)
    expect(isStoryRead(readStoryChapter(one, 'der-brief', 'b', null, later(2)).stories['der-brief'], ['a', 'b'])).toBe(true)
    expect(isStoryRead(undefined, ['a'])).toBe(false)
  })

  it('a clock that is behind still moves the place', () => {
    const ahead = at(base, 'a', 1, 100)
    const moved = at(ahead, 'a', 2, 1).stories['der-brief']
    expect((moved?.at ?? '') > later(100).toISOString()).toBe(true)
  })
})

describe('two devices reading the same story', () => {
  const a: StoryRecord = { read: ['x'], chapter: 'y', paragraph: 1, at: later(1).toISOString() }
  const b: StoryRecord = { read: ['w'], chapter: 'w', paragraph: 4, at: later(2).toISOString() }
  const c: StoryRecord = { read: [], chapter: 'z', paragraph: 0, at: later(2).toISOString() }

  it('merge by the union of the chapters and the later place, in any order', () => {
    expect(mergeStory(a, b)).toEqual({ read: ['w', 'x'], chapter: 'w', paragraph: 4, at: b.at })
    expect(mergeStory(b, a)).toEqual(mergeStory(a, b))
    expect(mergeStory(b, c)).toEqual(mergeStory(c, b))
    expect(mergeStory(mergeStory(a, b), c)).toEqual(mergeStory(a, mergeStory(b, c)))
    expect(mergeStory(a, a)).toEqual(a)
  })

  it('the documents merge the stories too', () => {
    const phone = at(base, 'a', 3, 5)
    const tablet = placeInStory(base, 'das-fest', { chapter: 'f', paragraph: 0 }, later(6))
    expect(Object.keys(mergeProgress(phone, tablet).stories).toSorted()).toEqual(['das-fest', 'der-brief'])
  })

  it('keeps the latest opened when there are too many', () => {
    const many = Object.fromEntries(Array.from({ length: MAX_STORIES + 1 }, (_, i): [string, StoryRecord] => [`s${i}`, { ...a, at: later(i).toISOString() }]))
    const kept = capStories(many)
    expect(Object.keys(kept)).toHaveLength(MAX_STORIES)
    expect(kept['s0']).toBeUndefined()
  })
})

describe('the stories on their way to the hub', () => {
  const after = readStoryChapter(at(base, 'a', 3, 5), 'der-brief', 'a', 'b', later(6))

  it('travel as one operation that the hub can apply twice', () => {
    const ops = diffOps(base, after, ids())
    expect(ops.map((op) => op.op)).toEqual(['stories'])
    expect(ops.every((op) => ProgressOpSchema.safeParse(op).success)).toBe(true)
    const once = applyOps(base, ops, [], later(10)).progress
    expect(once.stories).toEqual(after.stories)
    expect(applyOps(once, diffOps(base, after, ids()), [], later(10)).progress.stories).toEqual(after.stories)
  })

  it('a queue squeezed while offline still holds them, merged', () => {
    const first = diffOps(base, at(base, 'a', 1, 1), ids())
    const queue = coalesceOutbox([...first, ...diffOps(base, after, ids())], ids())
    expect(queue).toHaveLength(1)
    expect(applyOps(base, queue, [], later(10)).progress.stories).toEqual(after.stories)
  })

  it('a place in the future is brought back to now', () => {
    const ops = diffOps(base, at(base, 'a', 1, 9_999_999), ids())
    expect(applyOps(base, ops, [], later(10)).progress.stories['der-brief']?.at).toBe(later(10).toISOString())
  })
})

describe('the stories where they are kept', () => {
  const after = at(base, 'a', 3, 5)

  it('are one value of their own, written only when they change', () => {
    expect([...valuesToWrite(base, after).keys()].filter((k) => k.endsWith(':s'))).toEqual([keysOf('it-de').stories])
    expect([...valuesToWrite(after, { ...after, rev: 9 }).keys()]).not.toContain(keysOf('it-de').stories)
    expect(keysOf('it-de').all()).toContain(keysOf('it-de').stories)
    const layout = layoutOf(after)
    expect(layout.head).not.toContain('der-brief')
    expect(assemble('it-de', { head: layout.head, cards: [], lessons: [], mistakes: null, words: null, notes: null, stories: layout.stories }, NOW, 'UTC')?.progress.stories).toEqual(after.stories)
  })

  it('a value that cannot be read is named and the rest is kept', () => {
    const layout = layoutOf(after)
    const read = assemble('it-de', { head: layout.head, cards: [], lessons: [], mistakes: null, words: null, notes: null, stories: '{nope' }, NOW, 'UTC')
    expect(read?.progress.stories).toEqual({})
    expect(read?.dropped).toContainEqual({ part: 'stories', count: 1 })
  })

  it('a document written before there were stories has none, and a bad record is left out alone', () => {
    const { stories: _stories, ...old } = after
    expect(readProgress(old, 'it-de', NOW)?.progress.stories).toEqual({})
    expect(readProgress(old, 'it-de', NOW)?.dropped).toEqual([])
    const read = readProgress({ ...after, stories: { ...after.stories, bad: { chapter: 7 } } }, 'it-de', NOW)
    expect(Object.keys(read?.progress.stories ?? {})).toEqual(['der-brief'])
    expect(read?.dropped).toEqual([{ part: 'stories', count: 1 }])
  })

  it('more stories than one operation carries go in several, here and when the queue is squeezed, and the hub refuses one that carries more', () => {
    const many = Array.from({ length: MAX_STORIES_PER_OP + 1 }, (_, i) => `story-${String(i).padStart(3, '0')}`)
    const after = many.reduce((progress, id) => placeInStory(progress, id, { chapter: 'one', paragraph: 1 }, NOW), base)
    const sizes = (ops: readonly ProgressOp[]): number[] => ops.flatMap((op) => (op.op === 'stories' ? [Object.keys(op.stories).length] : []))
    const ops = diffOps(base, after, ids())
    expect(sizes(ops)).toEqual([MAX_STORIES_PER_OP, 1])
    expect(ops.every((op) => ProgressOpSchema.safeParse(op).success)).toBe(true)
    const one = diffOps(base, placeInStory(base, 'story-zzz', { chapter: 'one', paragraph: 1 }, NOW), ids())
    expect(sizes(coalesceOutbox([...ops, ...one], ids()))).toEqual([MAX_STORIES_PER_OP, 2])
    expect(applyOps(base, ops, [], NOW).progress.stories).toEqual(after.stories)
    expect(ProgressOpSchema.safeParse({ op: 'stories', id: 'x', stories: after.stories }).success).toBe(false)
  })
})
