/** Answer checking corrections of the format review: distinct with capitals, and the apostrophe per language. */
import { describe, expect, it } from 'vitest'
import { judgeText } from '../answer-check.js'

describe('distinct, capitals included', () => {
  it('is wrong when the typed text is a distinct entry, even where capitals are otherwise a note', () => {
    expect(judgeText('sie', ['Sie'], { language: 'de' })).toEqual({ verdict: 'right-note', note: 'capital' })
    expect(judgeText('sie', ['Sie'], { language: 'de', distinct: ['sie'] }).verdict).toBe('wrong')
    expect(judgeText('Sie', ['Sie'], { language: 'de', distinct: ['sie'] }).verdict).toBe('right')
    expect(judgeText('sie sind nett', ['Sie sind nett'], { language: 'de', distinct: ['sie sind nett'] }).verdict).toBe('wrong')
  })
})

describe('the apostrophe, per language', () => {
  it('German drops it with no space: geht\'s is gehts, typographic ’ included', () => {
    expect(judgeText('Mir gehts gut', ["Mir geht's gut"], { language: 'de' }).verdict).toBe('right')
    expect(judgeText("Mir geht's gut", ['Mir gehts gut'], { language: 'de' }).verdict).toBe('right')
    expect(judgeText('Mir geht’s gut', ["Mir geht's gut"], { language: 'de' }).verdict).toBe('right')
  })
  it('English still tells we\'re from were', () => {
    expect(judgeText('were', ["we're"], { language: 'en' }).verdict).not.toBe('right')
    expect(judgeText("we're", ["we're"], { language: 'en' }).verdict).toBe('right')
  })
  it('Italian keeps l\'acqua working (and still is not lacqua)', () => {
    expect(judgeText("l'acqua", ["l'acqua"], { language: 'it' }).verdict).toBe('right')
    expect(judgeText('l acqua', ["l'acqua"], { language: 'it' }).verdict).toBe('right')
    expect(judgeText('lacqua', ["l'acqua"], { language: 'it' }).verdict).not.toBe('right')
  })
})
