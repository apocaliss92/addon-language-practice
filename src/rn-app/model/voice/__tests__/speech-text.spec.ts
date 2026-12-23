import { describe, expect, it } from 'vitest'
import * as make from '../../__tests__/make.js'
import { speechTextOf } from '../speech-text.js'

describe('the text the phone says or expects for an exercise', () => {
  it('a listening and a dictation are read from what they carry to be heard', () => {
    expect(speechTextOf(make.listening('l', 'Der Zug fährt ab', ['a', 'b'], 0))).toBe('Der Zug fährt ab')
    expect(speechTextOf(make.dictation('d', 'Guten Morgen', ['Guten Morgen']))).toBe('Guten Morgen')
  })
  it('a pronunciation is its phrase', () => {
    expect(speechTextOf(make.pronunciation('p', 'Wo ist das Gleis', 'Where is the platform'))).toBe('Wo ist das Gleis')
  })
  it('the text the author wrote for the phone wins over the visible one', () => {
    expect(speechTextOf({ ...make.pronunciation('p', 'Gleis 4', 'Platform 4'), speech: 'Gleis vier' })).toBe('Gleis vier')
  })
  it('an exercise nobody speaks has none', () => {
    expect(speechTextOf(make.choice('c', 'q', ['a', 'b'], 0))).toBeNull()
  })
})
