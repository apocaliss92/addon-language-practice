import { describe, expect, it } from 'vitest'
import { placeLevel, type PlacementAnswer } from '../placement.js'

const answers = (level: PlacementAnswer['level'], right: number, total: number): PlacementAnswer[] =>
  Array.from({ length: total }, (_, i) => ({ level, correct: i < right }))

const AVAILABLE = ['A1', 'A2'] as const

describe('placeLevel', () => {
  it('everything wrong places at the lowest level', () => {
    expect(placeLevel([...answers('A1', 0, 4), ...answers('A2', 0, 4)], AVAILABLE)).toBe('A1')
  })

  it('placement is the first level not passed: A1 passed, A2 not, so A2', () => {
    expect(placeLevel([...answers('A1', 4, 4), ...answers('A2', 1, 4)], AVAILABLE)).toBe('A2')
  })

  it('passing both places at the highest available level', () => {
    expect(placeLevel([...answers('A1', 4, 4), ...answers('A2', 4, 4)], AVAILABLE)).toBe('A2')
  })

  it('failing A1 stops the climb even when a higher level was answered right (guessing)', () => {
    expect(placeLevel([...answers('A1', 1, 4), ...answers('A2', 4, 4)], AVAILABLE)).toBe('A1')
  })

  it('needs 70 percent to pass a level', () => {
    expect(placeLevel([...answers('A1', 2, 4), ...answers('A2', 0, 4)], AVAILABLE)).toBe('A1')
    expect(placeLevel([...answers('A1', 3, 4), ...answers('A2', 0, 4)], AVAILABLE)).toBe('A2')
  })

  it('a level with no answers does not pass', () => {
    expect(placeLevel(answers('A1', 4, 4), AVAILABLE)).toBe('A2')
    expect(placeLevel([], AVAILABLE)).toBe('A1')
  })

  it('never returns a level the content does not have', () => {
    expect(placeLevel([...answers('A1', 4, 4), ...answers('A2', 4, 4), ...answers('B1', 4, 4)], AVAILABLE)).toBe('A2')
  })
})
