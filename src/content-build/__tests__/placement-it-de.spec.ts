import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { PlacementTestSchema, type Level } from '../../shared/content-schema.js'
import { courseLevel, wholeCourse } from '../../shared/sentences/__tests__/course.js'
import { nextPlacementLevel, placeLevel } from '../../shared/placement.js'

const test = PlacementTestSchema.parse(JSON.parse(readFileSync(new URL('../../../content/it-de/placement.json', import.meta.url), 'utf8')))
const LEVELS_READ = wholeCourse().map((level) => level.level)
const of = (level: Level) => test.items.filter((item) => item.level === level).map((item) => item.exercise)

/** The test answered with the first `right[level]` questions of each level right and the others wrong. */
const placed = (right: Partial<Record<Level, number>>): Level =>
  placeLevel(LEVELS_READ.flatMap((level) => of(level).map((_, i) => ({ level, correct: i < (right[level] ?? 0) }))), LEVELS_READ)

/** The German sentence a question ends up with: the one written in full, or the prompt with the right option in its blank. */
const sentenceOf = (exercise: ReturnType<typeof of>[number]): string => {
  if (exercise.type === 'choice') return (/«(.+?)»/.exec(exercise.prompt)?.[1] ?? '').replace('___', exercise.options[exercise.answer] ?? '')
  return 'full' in exercise ? (exercise.full ?? '') : ''
}

describe('the Italian to German placement test', () => {
  it('asks eight questions of every level but the last, which is never asked, in the order of the levels', () => {
    expect(LEVELS_READ.map((level) => of(level).length)).toEqual([8, 8, 8, 0])
    expect(test.items.map((item) => item.level)).toEqual(LEVELS_READ.flatMap((level) => of(level).map(() => level)))
  })

  it('takes every B1 sentence from an example of a B1 unit, already read twice', () => {
    const examples = new Set(courseLevel('b1').units.flatMap((u) => u.lessons.flatMap((l) => [...l.intro.examples, ...l.items.flatMap((i) => i.examples)])).map((e) => e.text))
    expect(of('B1').map(sentenceOf).filter((sentence) => !examples.has(sentence))).toEqual([])
  })

  it('does not keep the right option of the B1 choices in one place', () => {
    expect(new Set(of('B1').flatMap((e) => (e.type === 'choice' ? [e.answer] : []))).size).toBe(3)
  })

  it('six right answers of eight pass a level, five do not', () => {
    expect(placed({ A1: 8, A2: 5 })).toBe('A2')
    expect(placed({ A1: 8, A2: 6 })).toBe('B1')
  })

  it('asks the B1 questions now that B2 follows, and none where B1 is the last level', () => {
    const passed = (['A1', 'A2'] as const).flatMap((level) => of(level).map(() => ({ level, correct: true })))
    expect(nextPlacementLevel(['A1', 'A2'], passed, LEVELS_READ)).toBe('B1')
    expect(nextPlacementLevel(['A1', 'A2'], passed, ['A1', 'A2', 'B1'])).toBeNull()
  })
})
