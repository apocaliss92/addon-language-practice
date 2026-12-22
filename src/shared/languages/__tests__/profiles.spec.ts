import { describe, expect, it } from 'vitest'
import { genderBadge, genderColour, genderShape, profileOf } from '../index.js'
import { judgeText } from '../../answer-check.js'

describe('language profiles', () => {
  it('names the genders of each learned language in order, with its article', () => {
    expect(profileOf('de').genders.map((g) => g.article)).toEqual(['der', 'die', 'das'])
    expect(profileOf('it').genders.map((g) => g.article)).toEqual(['il', 'la'])
    expect(profileOf('nl').genders.map((g) => g.article)).toEqual(['de', 'het'])
    expect(profileOf('en').genders).toEqual([])
  })

  it('colours by gender class and gives no colour past three classes', () => {
    expect(genderColour(profileOf('de'), 'feminine')).toBe('categoryB')
    expect(genderColour(profileOf('de'), 'neuter')).toBe('categoryC')
    expect(genderColour(profileOf('en'), 'masculine')).toBeNull()
    expect(genderBadge(profileOf('de'), 'masculine')?.article).toBe('der')
  })

  it('gives each gender class a shape as well as a colour, so the colour is never the only sign', () => {
    const shapes = (['masculine', 'feminine', 'neuter'] as const).map((g) => genderShape(profileOf('de'), g))
    expect(shapes).toEqual(['square', 'round', 'tab'])
    expect(new Set(shapes).size).toBe(3)
    expect(genderShape(profileOf('nl'), 'common')).toBe('square')
    expect(genderShape(profileOf('en'), 'masculine')).toBeNull()
    expect(genderBadge(profileOf('de'), 'feminine')?.shape).toBe('round')
  })

  it('requires the plural for German and Dutch nouns and verb fields from the profile level', () => {
    expect(profileOf('de').nounsNeedPlural).toBe(true)
    expect(profileOf('it').verbRequiredFrom['auxiliary']).toBe('A2')
    expect(profileOf('de').verbRequiredFrom['separable']).toBe('A1')
  })

  it('takes the accent rule from the profile: an Italian accent that changes the word is wrong', () => {
    expect(judgeText('e', ['è'], { language: 'it', strictAccents: true }).verdict).toBe('wrong')
    expect(judgeText('e', ['è'], { language: 'it' }).verdict).toBe('right-note')
    expect(judgeText('è', ['è'], { language: 'it' }).verdict).toBe('right')
  })
})
