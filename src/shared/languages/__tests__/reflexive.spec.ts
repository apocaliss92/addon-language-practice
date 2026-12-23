import { describe, expect, it } from 'vitest'
import type { Verb } from '../../content/item.js'
import { acceptedTerms, profileOf, shownTerm, spokenTerm } from '../index.js'

const verb = (term: string, rest: Partial<Verb> = {}): Verb => ({ kind: 'word', pos: 'verb', id: term, term, meaning: 'm', level: 'A2', examples: [{ text: 'x', translation: 'y' }], ...rest })

describe('a reflexive verb is written with its pronoun, the way each language joins it', () => {
  it('German writes sich before the lemma', () => {
    expect(shownTerm(profileOf('de'), verb('ärgern', { reflexive: true }))).toBe('sich ärgern')
  })
  it('Dutch writes zich before the lemma', () => {
    expect(shownTerm(profileOf('nl'), verb('haasten', { reflexive: true }))).toBe('zich haasten')
  })
  it('Italian attaches si to the infinitive', () => {
    expect(shownTerm(profileOf('it'), verb('lavare', { reflexive: true }))).toBe('lavarsi')
    expect(shownTerm(profileOf('it'), verb('porre', { reflexive: true }))).toBe('porsi')
  })
  it('English has no pronoun', () => {
    expect(shownTerm(profileOf('en'), verb('wash', { reflexive: true }))).toBe('wash')
  })
  it('a lemma that already holds the pronoun does not get it twice', () => {
    expect(shownTerm(profileOf('de'), verb('sich ärgern', { reflexive: true }))).toBe('sich ärgern')
    expect(shownTerm(profileOf('it'), verb('lavarsi', { reflexive: true }))).toBe('lavarsi')
  })
  it('a verb that is not reflexive is left alone', () => {
    expect(shownTerm(profileOf('de'), verb('ärgern'))).toBe('ärgern')
    expect(shownTerm(profileOf('de'), verb('ärgern', { reflexive: false }))).toBe('ärgern')
  })
})

describe('what is accepted when a question asks for the word', () => {
  it('a reflexive verb is accepted with and without its pronoun, whichever way the lemma is stored', () => {
    expect(acceptedTerms(profileOf('de'), verb('ärgern', { reflexive: true }))).toEqual(['sich ärgern', 'ärgern'])
    expect(acceptedTerms(profileOf('de'), verb('sich ärgern', { reflexive: true }))).toEqual(['sich ärgern', 'ärgern'])
    expect(acceptedTerms(profileOf('it'), verb('lavare', { reflexive: true }))).toEqual(['lavarsi', 'lavare'])
  })
  it('every other word accepts its lemma and nothing more', () => {
    expect(acceptedTerms(profileOf('de'), verb('ärgern'))).toEqual(['ärgern'])
    expect(acceptedTerms(profileOf('en'), verb('wash', { reflexive: true }))).toEqual(['wash'])
  })
})

describe('what the phone speaks', () => {
  it('is the term with its pronoun, unless speech is set', () => {
    expect(spokenTerm(profileOf('de'), verb('ärgern', { reflexive: true }))).toBe('sich ärgern')
    expect(spokenTerm(profileOf('de'), verb('ärgern', { reflexive: true, speech: 'ärgern bitte' }))).toBe('ärgern bitte')
    expect(spokenTerm(profileOf('de'), verb('gehen'))).toBe('gehen')
  })
})
