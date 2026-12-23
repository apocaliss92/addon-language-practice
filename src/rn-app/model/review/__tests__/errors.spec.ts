import { describe, expect, it } from 'vitest'
import { choice, listening } from '../../__tests__/make.js'
import { estimateMinutes, mistakeTurns, mistakesOf, unitTitles } from '../errors.js'
import { markExercise, recordAnswer } from '../../../../shared/progress.js'
import { DAY, answered, done, extraExercise } from '../../today/__tests__/world.js'
import type { PoolExercise } from '../../today/pool.js'
import type { VoiceStatus } from '../../voice/status.js'

const units = new Map([['lesson-1', 'In viaggio'], ['lesson-2', 'A tavola']])
const label = (g: string): string => g
const pool: readonly PoolExercise[] = [
  extraExercise(choice('c-1', 'Ich fahre mit ___ Zug.', ['der', 'dem'], 1)),
  extraExercise(choice('c-2', 'Wir warten auf ___ Bus.', ['den', 'dem'], 0)),
  { ...extraExercise(choice('c-3', 'Das ___ Brot.', ['der', 'das'], 1)), lessonId: 'lesson-2' },
  extraExercise(listening('l-1', 'hallo', ['a', 'b'], 0)),
]
const CAN: VoiceStatus = { speak: 'unsupported', listen: 'unsupported' }
const ABLE: VoiceStatus = { speak: 'ready', listen: 'ready' }

describe('the mistakes of the learner', () => {
  const progress = answered({ 'c-1': 'wrong', 'c-2': 'right', 'l-1': 'wrong' })

  it('are the exercises whose last answer is wrong, each with the right form and its reason', () => {
    const { rows } = mistakesOf(progress, pool, units, DAY, CAN, label)
    expect(rows.map((r) => [r.id, r.line, r.explanation])).toEqual([['c-1', 'Ich fahre mit dem Zug.', 'Because.']])
  })

  it('groups them by the unit they come from, in the order of the content', () => {
    const both = markExercise(answered({ 'c-1': 'wrong' }), 'lesson-2', 'c-3', 'wrong', new Date('2030-03-01T10:00:00Z'), 'UTC', ['c-3'])
    const { groups } = mistakesOf(both, pool, units, DAY, CAN, label)
    expect(groups.map((g) => [g.title, g.rows.length])).toEqual([['In viaggio', 1], ['A tavola', 1]])
  })

  it('a mistake answered right today is already off the list, by the same rule the review uses', () => {
    const fixed = recordAnswer(recordAnswer(progress, 'c-1', 'right', null, new Date('2030-03-10T10:00:00Z'), 'UTC'), 'c-1', 'right', null, new Date('2030-03-10T10:01:00Z'), 'UTC')
    expect(mistakesOf(fixed, pool, units, DAY, CAN, label).rows).toEqual([])
    const fixedInReview = done({ ...progress, mistakes: {} }, DAY, [{ kind: 'right', id: 'c-1', run: 0 }])
    expect(mistakesOf(fixedInReview, pool, units, DAY, CAN, label).rows).toEqual([])
  })

  it('a mistake in an exercise this phone cannot run is counted apart, never listed and never lost', () => {
    const { rows, blocked } = mistakesOf(progress, pool, units, DAY, CAN, label)
    expect(rows.map((r) => r.id)).not.toContain('l-1')
    expect(blocked).toBe(1)
    expect(mistakesOf(progress, pool, units, DAY, ABLE, label).blocked).toBe(0)
  })

  it('an exercise never answered is not a mistake', () => {
    expect(mistakesOf(answered({}), pool, units, DAY, CAN, label).rows).toEqual([])
  })
})

describe('how long a training of mistakes takes', () => {
  it('about 25 seconds each, at least a minute', () => {
    expect([1, 2, 9, 20].map(estimateMinutes)).toEqual([1, 1, 4, 8])
  })
})

describe('training the mistakes', () => {
  it('asks the listed ones, in the order of the list, each as a free turn', () => {
    const { rows } = mistakesOf(answered({ 'c-1': 'wrong', 'c-2': 'wrong' }), pool, units, DAY, CAN, label)
    expect(mistakeTurns(rows)).toEqual([{ kind: 'exercise', id: 'c-1', group: 'free', again: false }, { kind: 'exercise', id: 'c-2', group: 'free', again: false }])
  })
  it('names each lesson`s unit, for the grouping', () => {
    const lesson = { id: 'lesson-1', title: 'l', canDo: 'c', topic: 'public' as const, grammar: 'g', intro: { text: 't', examples: [] }, items: [], exercises: [] }
    const unit = { schemaVersion: 2 as const, pair: 'it-de', level: 'A1' as const, id: 'u', title: 'In viaggio', lessons: [lesson] }
    expect(unitTitles([{ id: 'x', from: 'it', to: 'de', level: 'A1', title: 'A1', version: '1', units: [unit] }]).get('lesson-1')).toBe('In viaggio')
  })
})
