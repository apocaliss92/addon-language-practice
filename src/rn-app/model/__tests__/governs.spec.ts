import { describe, expect, it } from 'vitest'
import type { Verb } from '../../../shared/content/item.js'
import { governsOf } from '../governs.js'

const word = (rest: Partial<Verb>): Verb => ({ kind: 'word', pos: 'verb', id: 'a', term: 'a', meaning: 'm', level: 'A2', examples: [{ text: 'x', translation: 'y' }], ...rest })

describe('what a word governs', () => {
  it('names the case and the preposition that takes it', () => {
    expect(governsOf(word({ governs: { case: 'accusative', preposition: 'über' } }))).toEqual({ case: 'accusative', preposition: 'über' })
  })
  it('names the case alone when there is no preposition', () => {
    expect(governsOf(word({ governs: { case: 'dative' } }))).toEqual({ case: 'dative', preposition: null })
  })
  it('is null for a word that governs nothing', () => {
    expect(governsOf(word({}))).toBeNull()
  })
})
