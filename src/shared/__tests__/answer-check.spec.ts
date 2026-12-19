import { describe, expect, it } from 'vitest'
import { checkChoice, checkReorder, checkText, normalizeAnswer } from '../answer-check.js'

describe('normalizeAnswer', () => {
  it('ignores case, accents, punctuation and extra spaces', () => {
    expect(normalizeAnswer('  Perché,   NO?! ')).toBe('perche no')
  })

  it('treats curly and straight apostrophes the same and keeps the word break', () => {
    expect(normalizeAnswer("L’amico")).toBe(normalizeAnswer("l'amico"))
    expect(normalizeAnswer("l'amico")).toBe('l amico')
  })

  it('keeps digits and non-latin letters', () => {
    expect(normalizeAnswer('Ich bin 25')).toBe('ich bin 25')
    expect(normalizeAnswer('привет!')).toBe('привет')
  })
})

describe('checkText (fill-in and translation)', () => {
  it('accepts any of the accepted answers, leniently', () => {
    expect(checkText('Io sono felice.', ['io sono felice', 'sono felice'])).toBe(true)
    expect(checkText('sono felice', ['io sono felice', 'sono felice'])).toBe(true)
  })

  it('accepts a missing accent', () => {
    expect(checkText('cosi', ['così'])).toBe(true)
  })

  it('rejects a different word', () => {
    expect(checkText('sono triste', ['io sono felice', 'sono felice'])).toBe(false)
  })

  it('rejects an empty answer even if an accepted answer normalises to empty', () => {
    expect(checkText('   ', ['...'])).toBe(false)
    expect(checkText('', ['casa'])).toBe(false)
  })

  it('is word-order sensitive', () => {
    expect(checkText('felice sono', ['sono felice'])).toBe(false)
  })
})

describe('checkChoice', () => {
  it('is true only for the answer index', () => {
    expect(checkChoice(2, 2)).toBe(true)
    expect(checkChoice(1, 2)).toBe(false)
    expect(checkChoice(null, 0)).toBe(false)
  })
})

describe('checkReorder', () => {
  it('compares the built sentence with the target, leniently', () => {
    expect(checkReorder(['Io', 'bevo', 'acqua'], ['io', 'bevo', 'acqua'])).toBe(true)
    expect(checkReorder(['bevo', 'io', 'acqua'], ['io', 'bevo', 'acqua'])).toBe(false)
  })

  it('needs every word placed', () => {
    expect(checkReorder(['io', 'bevo'], ['io', 'bevo', 'acqua'])).toBe(false)
    expect(checkReorder([], ['io'])).toBe(false)
  })
})
