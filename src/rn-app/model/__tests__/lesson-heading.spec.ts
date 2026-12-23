import { describe, expect, it } from 'vitest'
import { lessonHeading } from '../lesson-heading.js'

const spine = new Map([['de.nouns.caps', 'I nomi con la maiuscola']])

describe('the heading of a lesson rule', () => {
  it('is the spine label of the lesson tag', () => {
    expect(lessonHeading({ grammar: 'In tedesco tutti i nomi si scrivono con la maiuscola, sempre, anche in mezzo a una frase', grammarTag: 'de.nouns.caps' }, spine)).toBe('I nomi con la maiuscola')
  })
  it('falls back to the written point with no spine, no tag, or a tag the spine does not know', () => {
    expect(lessonHeading({ grammar: 'Regola lunga', grammarTag: 'de.nouns.caps' }, new Map())).toBe('Regola lunga')
    expect(lessonHeading({ grammar: 'Regola lunga' }, spine)).toBe('Regola lunga')
    expect(lessonHeading({ grammar: 'Regola lunga', grammarTag: 'other' }, spine)).toBe('Regola lunga')
  })
})
