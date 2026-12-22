import { describe, expect, it } from 'vitest'
import { RATING } from '../fsrs.js'
import { keysOf, layoutOf, valuesToWrite } from '../layout.js'
import { serialiseOutbox } from '../local-state.js'
import { addWords, emptyProgress, markExercise, reviewWord, type Progress } from '../progress.js'
import { diffOps, type ProgressOp } from '../progress-ops.js'

/** The phone's key-value storage is shared with every other app on Android. */
export const MAX_VALUE_BYTES = 256 * 1024
export const MAX_APP_BYTES = 1024 * 1024

const NOW = new Date('2026-03-10T08:00:00.000Z')
const bytes = (text: string): number => Buffer.byteLength(text, 'utf8')

const WORDS = 5000
const IDIOMS = 600
const LESSONS = 350
const EXERCISES = 14
const slug = (i: number): string => `w${i.toString(36)}-${['house', 'to-eat', 'good', 'quick', 'water', 'to-go', 'friend'][i % 7]}`

/** The plan's full course, every facet that APPLIES to an item studied: nouns (40% of words) have four, other words two, an idiom two. */
function fullCourse(): Progress {
  let p = emptyProgress('en-it', NOW)
  const ids: string[] = []
  for (let i = 0; i < WORDS; i += 1) {
    const item = slug(i)
    ids.push(`${item}:recognise`, `${item}:produce`)
    if (i % 5 < 2) ids.push(`${item}:gender`, `${item}:plural`)
  }
  for (let i = 0; i < IDIOMS; i += 1) ids.push(`idiom${i.toString(36)}-at-the-end:recognise`, `idiom${i.toString(36)}-at-the-end:idiom-meaning`)
  p = addWords(p, ids.map((id) => ({ id })), NOW)
  for (const [n, id] of ids.entries()) p = reviewWord(p, id, n % 5 === 0 ? RATING.again : RATING.good, new Date(NOW.getTime() + (n % 400) * 60_000), 'UTC')
  const days: string[] = []
  for (let d = 0; d < 1000; d += 1) days.push(new Date(NOW.getTime() - d * 86_400_000).toISOString().slice(0, 10))
  p = { ...p, days: days.toReversed(), reviewMinutesToday: { day: '2026-03-10', byDevice: { phone: 10 } } }
  for (let l = 0; l < LESSONS; l += 1) {
    const lesson = `unit-${(l / 3) | 0}-lesson-${l}`
    const exerciseIds = Array.from({ length: EXERCISES }, (_, e) => `${lesson}-exercise-${e}`)
    for (const [e, id] of exerciseIds.entries()) p = markExercise(p, lesson, id, e % 4 === 0 ? 'wrong' : 'right', NOW, 'UTC', exerciseIds)
  }
  return p
}

/** What a phone that was offline for a while holds: some hundreds of changed cards, a few lessons and days. */
function pendingOps(from: Progress, to: Progress): readonly ProgressOp[] {
  let n = 0
  return diffOps(from, to, () => `op-${(n += 1).toString(36)}`)
}

describe('the phone budget at the full course size', () => {
  const course = fullCourse()
  const layout = layoutOf(course)
  const catalog = JSON.stringify({ schemaVersion: 2, levels: Array.from({ length: 12 }, (_, i) => ({ pair: 'en-it', level: 'A1', title: `Level ${i}`, hash: 'a'.repeat(16), bytes: 99999, units: Array.from({ length: 6 }, (_u, u) => ({ id: `unit-${u}`, title: 'A unit of the course', hash: 'b'.repeat(16), bytes: 12345 })) })) })
  const placement = 'p'.repeat(8 * 1024)
  const edited = (() => {
    let p = course
    for (let i = 0; i < 300; i += 1) p = reviewWord(p, `${slug(i * 7)}:recognise`, RATING.easy, new Date(NOW.getTime() + 86_400_000 + i * 60_000), 'UTC')
    for (let l = 0; l < 40; l += 1) p = markExercise(p, `unit-${l}-lesson-${l * 3}`, `unit-${l}-lesson-${l * 3}-extra`, 'right', NOW, 'UTC', [])
    return p
  })()
  const outbox = serialiseOutbox(pendingOps(course, edited))

  const values = new Map<string, string>([[keysOf('en-it').head, layout.head], [keysOf('en-it').outbox, outbox], ['catalog', catalog], ['placement:en-it', placement]])
  for (const [shard, text] of layout.cards) values.set(keysOf('en-it').cards(shard), text)
  for (const [shard, text] of layout.lessons) values.set(keysOf('en-it').lessons(shard), text)
  if (layout.mistakes !== null) values.set(keysOf('en-it').mistakes, layout.mistakes)

  it('has the size the plan names', () => {
    expect(Object.keys(course.cards).length).toBeGreaterThan(14_000)
    expect(Object.keys(course.completed)).toHaveLength(LESSONS)
  })

  it('no stored value is over 256 KB', () => {
    const largest = Math.max(...[...values.values()].map(bytes))
    expect(largest).toBeLessThanOrEqual(MAX_VALUE_BYTES)
  })

  it('the whole app, with its queue of unsent changes and the catalog, is under 1 MB', () => {
    const total = [...values.entries()].reduce((sum, [key, text]) => sum + bytes(key) + bytes(text), 0)
    expect(total).toBeLessThanOrEqual(MAX_APP_BYTES)
  })

  it('an answer writes one small card shard and the head, a few KB in all', () => {
    const answered = reviewWord(course, `${slug(3)}:recognise`, RATING.good, new Date(NOW.getTime() + 3_600_000), 'UTC')
    const written = [...valuesToWrite(course, answered).values()].filter((text): text is string => text !== null)
    expect(written).toHaveLength(2)
    expect(Math.max(...written.map(bytes))).toBeLessThan(16 * 1024)
  })
})
