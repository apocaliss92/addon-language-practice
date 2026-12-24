import { describe, expect, it } from 'vitest'
import { assemble, headOf, keysOf, layoutOf, textsOf, valuesToWrite } from '../layout.js'
import { SHARD_COUNT, shardOf } from '../shard.js'
import { addWords, emptyProgress, markExercise, reviewWord, type Progress } from '../progress.js'
import { RATING } from '../fsrs.js'

const NOW = new Date('2026-03-10T08:00:00.000Z')
const LATER = new Date('2026-03-10T08:05:00.000Z')

function learner(): Progress {
  let p = emptyProgress('en-it', NOW)
  p = addWords(p, [{ id: 'mangiare:recognise' }, { id: 'casa:recognise' }, { id: 'casa:gender' }, { id: 'amico:recognise' }], NOW)
  p = reviewWord(p, 'casa:recognise', RATING.good, NOW, 'UTC')
  p = markExercise(p, 'greetings', 'greetings-hello', 'right', NOW, 'UTC', [])
  p = markExercise(p, 'ordering', 'ordering-coffee', 'wrong', NOW, 'UTC', [])
  return { ...p, level: 'A2', reviewMinutesToday: { day: '2026-03-10', byDevice: { phone: 7 } } }
}

describe('the stored layout', () => {
  it('splits into a head, card shards and lesson shards, and assembles to the same progress', () => {
    const p = learner()
    const layout = layoutOf(p)
    const back = assemble('en-it', { ...textsOf(layout), words: null, stories: null }, NOW, 'UTC')
    expect(back?.dropped).toEqual([])
    expect(back?.progress).toEqual(p)
  })

  it('the head holds no cards and no lesson records, but the settings, days and the review minutes', () => {
    const head = JSON.parse(headOf(learner()))
    expect(head).not.toHaveProperty('cards')
    expect(head).not.toHaveProperty('completed')
    expect(head).toMatchObject({ level: 'A2', reviewMinutesToday: { day: '2026-03-10', byDevice: { phone: 7 } }, days: ['2026-03-10'] })
  })

  it('every facet of an item is in one card shard, and a lesson is in the shard of its id', () => {
    const layout = layoutOf(learner())
    expect(layout.cards.has(shardOf('casa'))).toBe(true)
    expect(layout.lessons.has(shardOf('greetings'))).toBe(true)
    expect(layout.cards.size).toBeLessThanOrEqual(SHARD_COUNT)
  })

  it('one answer rewrites the head and ONE card shard, nothing else', () => {
    const before = learner()
    const after = reviewWord(before, 'mangiare:recognise', RATING.easy, LATER, 'UTC')
    const written = [...valuesToWrite(before, after).keys()].toSorted()
    expect(written).toEqual([keysOf('en-it').head, keysOf('en-it').cards(shardOf('mangiare'))].toSorted())
  })

  it('one exercise rewrites the head and ONE lesson shard, nothing else', () => {
    const before = learner()
    const after = markExercise(before, 'greetings', 'greetings-bye', 'right', LATER, 'UTC', [])
    const written = [...valuesToWrite(before, after).keys()].toSorted()
    expect(written).toEqual([keysOf('en-it').head, keysOf('en-it').lessons(shardOf('greetings'))].toSorted())
  })

  it('writes nothing when nothing changed', () => {
    const p = learner()
    expect(valuesToWrite(p, p).size).toBe(0)
  })

  it('a shard that became empty is written as removed (null)', () => {
    const before = learner()
    const { cards: _gone, ...rest } = before
    const after: Progress = { ...rest, cards: {} }
    const writes = valuesToWrite(before, after)
    expect(writes.get(keysOf('en-it').cards(shardOf('casa')))).toBeNull()
  })

  it('a first write (no previous copy) writes everything that exists', () => {
    const p = learner()
    const writes = valuesToWrite(null, p)
    expect(writes.get(keysOf('en-it').head)).toBe(layoutOf(p).head)
    expect(writes.size).toBe(1 + (layoutOf(p).mistakes === null ? 0 : 1) + layoutOf(p).cards.size + layoutOf(p).lessons.size)
  })

  it('a shard that cannot be read is reported, and the rest still reads', () => {
    const layout = layoutOf(learner())
    const back = assemble('en-it', { ...textsOf(layout), cards: ['{broken', ...layout.cards.values()], mistakes: null, words: null, stories: null }, NOW)
    expect(back?.dropped.length).toBeGreaterThan(0)
    expect(Object.keys(back?.progress.cards ?? {}).length).toBe(4)
  })
})
