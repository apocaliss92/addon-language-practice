import { describe, expect, it } from 'vitest'
import * as make from './make.js'
import { reviewLine } from '../review-line.js'

const label = (g: string): string => `<${g}>`

describe('the line "to remember" for a mistake', () => {
  it('puts the right option inside the sentence of a choice with a blank', () => {
    expect(reviewLine(make.choice('c', 'Ich fahre mit ___ Zug nach Köln.', ['das', 'dem', 'der'], 1), label)).toBe('Ich fahre mit dem Zug nach Köln.')
  })
  it('names the prompt next to the right option when a choice has no blank', () => {
    expect(reviewLine(make.choice('c', 'Which one is "cat"?', ['cane', 'gatto'], 1), label)).toBe('Which one is "cat"? gatto')
  })
  it('shows the whole right sentence of a fill and the right order of a reorder', () => {
    expect(reviewLine(make.fill('f', 'Ich fahre mit ___ Zug.', ['dem']), label)).toBe('Ich fahre mit dem Zug.')
    expect(reviewLine(make.reorder('r', 'x', ['b', 'a'], ['a', 'b']), label)).toBe('a b')
  })
  it('puts the gender label next to its noun, in a three-gender and a two-class language', () => {
    expect(reviewLine(make.gender('g', 'Verspätung', 'feminine'), label)).toBe('Verspätung: <feminine>')
    expect(reviewLine(make.gender('g', 'kat', 'common'), label)).toBe('kat: <common>')
  })
  it('puts the meaning next to the idiom', () => {
    expect(reviewLine({ ...make.choice('i', 'x', ['a', 'b'], 0), type: 'idiom-meaning', idiom: 'Bahnhof verstehen', options: ['non capire niente', 'b'], answer: 0 }, label)).toBe('Bahnhof verstehen: non capire niente')
  })
})
