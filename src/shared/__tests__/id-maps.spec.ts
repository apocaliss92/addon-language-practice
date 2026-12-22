import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { applyIdMap, idMapOf, loadIdMaps } from '../id-maps.js'
import { applyOps, type ProgressOp } from '../progress-ops.js'
import { readProgress } from '../progress-read.js'
import { UnitFileSchema } from '../content-schema.js'
import { emptyProgress, lessonDone, lessonFinished, lessonScoreOf, type LessonRecord, type Progress, type StoredCard } from '../progress.js'

const NOW = new Date('2026-03-10T08:00:00.000Z')
const card = (stability: number, lastReview: string | null = '2026-03-01T08:00:00.000Z'): StoredCard => ({ due: '2026-03-12T08:00:00.000Z', stability, difficulty: 5, reps: 3, lapses: 0, lastReview, state: 'review' })

/** Progress as a phone wrote it before the content moved to the v2 ids; the numbers are markers that must survive. */
function oldProgress(): Progress {
  return {
    ...emptyProgress('en-it', NOW),
    completed: {
      'a1-u1-l1': { best: 0.77, at: NOW.toISOString(), finished: true, run: 2, outcomes: { 'a1-l1-e1': 'right', 'a1-l1-e2': 'wrong' } },
    },
    cards: { 'a1-ciao': card(7.77), 'a1-anni': card(3.33) },
  }
}

const CONTENT = join(import.meta.dirname, '..', '..', '..', 'content')

// The maps come from the content on disk, the way the hub loads them: nothing is registered by hand.
beforeAll(async () => {
  expect((await loadIdMaps(['en-it'], async (path) => readFileSync(join(CONTENT, path), 'utf8'))).failures).toEqual([])
})

describe('applyIdMap', () => {
  let map: ReturnType<typeof idMapOf> = null
  beforeAll(() => {
    map = idMapOf('en-it')
  })

  it('moves a lesson record, its exercise outcomes and a word card to the new ids, keeping what they hold', () => {
    const moved = applyIdMap(oldProgress(), map)
    expect(Object.keys(moved.completed)).toEqual(['greetings'])
    expect(moved.completed['greetings']).toMatchObject({ best: 0.77, finished: true, run: 2, outcomes: { 'greetings-morning': 'right', 'greetings-name': 'wrong' } })
    expect(moved.cards['ciao:recognise']?.stability).toBe(7.77)
    expect(moved.cards['anno:recognise']?.stability).toBe(3.33)
    expect(moved.cards['a1-ciao']).toBeUndefined()
  })

  it('changes nothing the second time, and nothing for a pair without a map', () => {
    const once = applyIdMap(oldProgress(), map)
    expect(applyIdMap(once, map)).toEqual(once)
    const other = { ...oldProgress(), pair: 'it-de' }
    expect(idMapOf('it-de')).toBeNull()
    expect(applyIdMap(other, idMapOf('it-de'))).toEqual(other)
  })

  it('drops what has no counterpart any more and merges two old ids that became one', () => {
    const table = { schemaVersion: 2 as const, pair: 'en-it', words: { 'a1-ciao': 'ciao', 'a1-hi': 'ciao', 'a1-gone': null }, lessons: {}, exercises: {} }
    const progress: Progress = { ...emptyProgress('en-it', NOW), cards: { 'a1-ciao': card(1, '2026-03-01T08:00:00.000Z'), 'a1-hi': card(9, '2026-03-05T08:00:00.000Z'), 'a1-gone': card(5) } }
    const moved = applyIdMap(progress, table)
    expect(Object.keys(moved.cards)).toEqual(['ciao:recognise'])
    expect(moved.cards['ciao:recognise']?.stability).toBe(9)
  })

  it('is applied wherever a stored progress is read', () => {
    const read = readProgress(JSON.parse(JSON.stringify(oldProgress())), 'en-it', NOW)
    expect(read?.progress.completed['greetings']?.best).toBe(0.77)
    expect(read?.progress.cards['ciao:recognise']?.stability).toBe(7.77)
  })

  it('is applied to an operation a phone queued before the update, so the hub never stores an old id', () => {
    const op: ProgressOp = { op: 'lesson', id: 'o1', lessonId: 'a1-u1-l1', record: { best: null, at: NOW.toISOString(), finished: false, run: 0, outcomes: { 'a1-l1-e3': 'right' } } }
    const { progress } = applyOps(emptyProgress('en-it', NOW), [op], [], NOW)
    expect(Object.keys(progress.completed)).toEqual(['greetings'])
    expect(progress.completed['greetings']?.outcomes).toEqual({ 'greetings-meet': 'right' })
  })
})

describe('a lesson finished in the old content', () => {
  const unit = UnitFileSchema.parse(JSON.parse(readFileSync(new URL('../../../content/en-it/a1/meeting-people.json', import.meta.url), 'utf8')))
  const lesson = unit.lessons.find((l) => l.id === 'greetings')
  const newIds = (lesson?.exercises ?? []).map((e) => e.id)
  const OLD = ['a1-l1-e1', 'a1-l1-e2', 'a1-l1-e3', 'a1-l1-e4', 'a1-l1-e5', 'a1-l1-e6']
  /** A record as the old content wrote it: the lesson's six exercises answered, `finished` still false (it was set only on a repeat). */
  const v1 = (answered: readonly string[], over: Partial<LessonRecord> = {}): Progress => ({
    ...emptyProgress('en-it', NOW),
    completed: { 'a1-u1-l1': { best: null, at: NOW.toISOString(), finished: false, run: 0, outcomes: Object.fromEntries(answered.map((id, i) => [id, i === 5 ? 'wrong' : 'right'])), ...over } },
  })

  it('the new lesson has more exercises than the old one had', () => {
    expect(newIds.length).toBeGreaterThan(OLD.length)
  })

  it('moves as finished, with its old score, when every old exercise was answered', () => {
    const read = readProgress(JSON.parse(JSON.stringify(v1(OLD))), 'en-it', NOW)?.progress
    if (read === undefined) throw new Error('unreadable')
    expect(lessonFinished(read, 'greetings', newIds)).toBe(true)
    expect(lessonScoreOf(read, 'greetings', newIds)).toBeCloseTo(5 / 6)
    expect(lessonDone(read, { id: 'greetings', exercises: newIds.map((id) => ({ id })) })).toBe(true)
  })

  it('a lesson with an old exercise unanswered stays unfinished, and its answers carry over', () => {
    const read = readProgress(JSON.parse(JSON.stringify(v1(OLD.slice(0, 5)))), 'en-it', NOW)?.progress
    if (read === undefined) throw new Error('unreadable')
    expect(lessonFinished(read, 'greetings', newIds)).toBe(false)
    expect(Object.keys(read.completed['greetings']?.outcomes ?? {})).toHaveLength(5)
  })

  it('is applied once: reading the moved document again changes nothing', () => {
    const once = readProgress(JSON.parse(JSON.stringify(v1(OLD))), 'en-it', NOW)?.progress
    if (once === undefined) throw new Error('unreadable')
    expect(readProgress(JSON.parse(JSON.stringify(once)), 'en-it', NOW)?.progress.completed).toEqual(once.completed)
  })

  it('also lands through an operation a phone queued before the update', () => {
    const record = v1(OLD).completed['a1-u1-l1']
    if (record === undefined) throw new Error('fixture')
    const op: ProgressOp = { op: 'lesson', id: 'o9', lessonId: 'a1-u1-l1', record }
    const { progress } = applyOps(emptyProgress('en-it', NOW), [op], [], NOW)
    expect(lessonFinished(progress, 'greetings', newIds)).toBe(true)
  })
})

describe('a chain of renames', () => {
  const chain = { schemaVersion: 2 as const, pair: 'it-de', words: {}, lessons: {}, exercises: {}, renames: { hund: 'hunde', hunde: 'hundee' } }
  const held = (...ids: string[]): Progress => ({ ...emptyProgress('it-de', NOW), cards: Object.fromEntries(ids.map((id, i) => [id, card(i + 1)])) })

  it('brings a card of the oldest id straight to the last one, whatever its facet', () => {
    const moved = applyIdMap(held('hund:recognise', 'hund:gender'), chain)
    expect(Object.keys(moved.cards).toSorted()).toEqual(['hundee:gender', 'hundee:recognise'])
    expect(moved.cards['hundee:recognise']?.stability).toBe(1)
  })

  it('moves a card of the middle id too, and merges the cards that meet', () => {
    const moved = applyIdMap(held('hund:recognise', 'hunde:recognise'), chain)
    expect(Object.keys(moved.cards)).toEqual(['hundee:recognise'])
  })

  it('changes nothing the second time', () => {
    const once = applyIdMap(held('hund:recognise', 'hunde:gender'), chain)
    expect(applyIdMap(once, chain)).toEqual(once)
  })

  it('stops at a cycle instead of looping, and still changes nothing the second time', () => {
    const loop = { ...chain, renames: { a: 'b', b: 'a' } }
    const once = applyIdMap(held('a:recognise', 'b:recognise'), loop)
    expect(applyIdMap(once, loop)).toEqual(once)
  })

  it('follows a word map and then the renames, and follows a chain in the lesson table', () => {
    const table = { ...chain, words: { 'a1-hund': 'hund' }, lessons: { 'old-l': 'mid-l', 'mid-l': 'new-l' } }
    const progress: Progress = { ...held('a1-hund'), completed: { 'old-l': { best: 0.9, at: NOW.toISOString(), finished: true, run: 0, outcomes: {} } } }
    const moved = applyIdMap(progress, table)
    expect(Object.keys(moved.cards)).toEqual(['hundee:recognise'])
    expect(Object.keys(moved.completed)).toEqual(['new-l'])
  })
})
