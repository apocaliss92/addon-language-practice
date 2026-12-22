import { describe, expect, it } from 'vitest'
import { emptyMatch, isComplete, isStacked, pairNumber, tapLeft, tapRight } from '../match.js'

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

describe('a match whose words do not fit two columns', () => {
  const pairsOf = (...left: string[]): readonly { readonly left: string; readonly right: string }[] => left.map((l) => ({ left: l, right: 'x' }))
  it('stacks when any single word is longer than a half-width column holds, whatever the language', () => {
    expect(isStacked(pairsOf('der Bahnsteig', 'die Fahrplanauskunft', 'das Gleis'))).toBe(true)
    expect(isStacked([{ left: 'il binario', right: 'Anschlussverbindungen' }])).toBe(true)
  })
  it('stays in two columns for short words, however many words a label has', () => {
    expect(isStacked(pairsOf('der Bahnsteig', 'die Verspätung', 'le informazioni sugli orari'))).toBe(false)
  })

  it('stacks sooner at a larger text size, in proportion: a word that fits at normal size does not at twice the size', () => {
    const pairs = pairsOf('der Bahnsteig', 'die Verspätung')
    expect(isStacked(pairs, 1)).toBe(false)
    expect(isStacked(pairs, 1.5)).toBe(true)
    expect(isStacked(pairsOf('das Gleis', 'der Zug'), 2)).toBe(false)
  })

  it('never lets the columns be wider than the normal size, and ignores a scale that is not a number', () => {
    expect(isStacked(pairsOf('der Bahnsteig'), 0.5)).toBe(isStacked(pairsOf('der Bahnsteig'), 1))
    expect(isStacked(pairsOf('der Bahnsteig'), Number.NaN)).toBe(false)
  })
})
