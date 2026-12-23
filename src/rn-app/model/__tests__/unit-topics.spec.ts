import { describe, expect, it } from 'vitest'
import { unitTopics } from '../unit-topics.js'

const spine = new Map([['a', 'mit + dativo'], ['b', 'I nomi con la maiuscola'], ['c', 'Il plurale']])

describe('the topics of a unit', () => {
  it('lists each label once, in lesson order, at most two', () => {
    expect(unitTopics([{ grammarTag: 'b' }, { grammarTag: 'b' }, { grammarTag: 'a' }, { grammarTag: 'c' }], spine)).toEqual(['I nomi con la maiuscola', 'mit + dativo'])
  })
  it('leaves out a lesson with no tag and a tag the spine does not name', () => {
    expect(unitTopics([{}, { grammarTag: 'zz' }], spine)).toEqual([])
    expect(unitTopics([{ grammarTag: 'a' }], new Map())).toEqual([])
  })
})
