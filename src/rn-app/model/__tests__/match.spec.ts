import { describe, expect, it } from 'vitest'
import { emptyMatch, isComplete, pairNumber, tapLeft, tapRight } from '../match.js'

describe('the match exercise state', () => {
  it('pairs a left word with the right one tapped after it, and numbers pairs in the order they were made', () => {
    let s = emptyMatch(3)
    s = tapLeft(s, 1)
    expect(s.pending).toBe(1)
    s = tapRight(s, 2)
    expect(s).toMatchObject({ pending: null, pairs: [null, 2, null] })
    s = tapRight(tapLeft(s, 0), 0)
    expect(pairNumber(s, 1)).toBe(1)
    expect(pairNumber(s, 0)).toBe(2)
    expect(pairNumber(s, 2)).toBeNull()
  })

  it('ignores a right word tapped with no left word waiting', () => {
    expect(tapRight(emptyMatch(3), 1)).toEqual(emptyMatch(3))
  })

  it('tapping the waiting left word again lets it go', () => {
    expect(tapLeft(tapLeft(emptyMatch(3), 0), 0).pending).toBeNull()
  })

  it('tapping a left word that is paired breaks the pair and waits for a new right one', () => {
    let s = tapRight(tapLeft(emptyMatch(3), 0), 1)
    s = tapLeft(s, 0)
    expect(s.pairs[0]).toBeNull()
    expect(s.pending).toBe(0)
    expect(pairNumber(s, 0)).toBeNull()
  })

  it('a right word taken by another left word moves to the new one', () => {
    let s = tapRight(tapLeft(emptyMatch(3), 0), 2)
    s = tapRight(tapLeft(s, 1), 2)
    expect(s.pairs).toEqual([null, 2, null])
  })

  it('tapping a paired right word with nothing waiting breaks that pair', () => {
    let s = tapRight(tapLeft(emptyMatch(3), 0), 2)
    s = tapRight(s, 2)
    expect(s.pairs).toEqual([null, null, null])
  })

  it('is complete only when every left word has a right one', () => {
    let s = emptyMatch(2)
    expect(isComplete(s)).toBe(false)
    s = tapRight(tapLeft(s, 0), 1)
    expect(isComplete(s)).toBe(false)
    s = tapRight(tapLeft(s, 1), 0)
    expect(isComplete(s)).toBe(true)
  })
})
