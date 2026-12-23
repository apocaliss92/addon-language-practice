import { describe, expect, it } from 'vitest'
import { profileOf } from '../../../../shared/languages/index.js'
import { compareSpoken } from '../spoken.js'

const de = profileOf('de').fold
const marks = (c: ReturnType<typeof compareSpoken>): string => c.words.map((w) => `${w.word}${w.understood ? '+' : '-'}`).join(' ')

describe('comparing what was heard with the sentence', () => {
  it('ignores case, punctuation and spacing', () => {
    const c = compareSpoken('Von welchem Gleis fährt der Zug ab?', ['von welchem gleis fährt der zug ab'], de)
    expect(c.complete).toBe(true)
    expect(c.understood).toBe(7)
  })

  it('takes ß and ss as the same letters (the language profile decides)', () => {
    expect(compareSpoken('Ich heiße Anna.', ['Ich heisse Anna'], de).complete).toBe(true)
    expect(compareSpoken('Ich heisse Anna.', ['ich heiße anna'], de).complete).toBe(true)
  })

  it('shows which words were understood and which were not', () => {
    const c = compareSpoken('Von welchem Gleis fährt der Zug ab?', ['von welchem fährt der zug ab'], de)
    expect(marks(c)).toBe('Von+ welchem+ Gleis- fährt+ der+ Zug+ ab?+')
    expect(c.complete).toBe(false)
    expect(c.understood).toBe(6)
  })

  it('uses the alternative that understood the most', () => {
    const c = compareSpoken('Wo ist der Bahnhof', ['wo ist der Bahn hoff', 'wo ist der Bahnhof'], de)
    expect(c.complete).toBe(true)
  })

  it('does not count a word twice, and keeps the order', () => {
    expect(marks(compareSpoken('der Zug und der Bus', ['der zug'], de))).toBe('der+ Zug+ und- der- Bus-')
    const swapped = compareSpoken('ja nein', ['nein ja'], de)
    expect([swapped.understood, swapped.complete]).toEqual([1, false])
  })

  it('understands nothing from nothing', () => {
    const c = compareSpoken('Guten Tag', [], de)
    expect(c.understood).toBe(0)
    expect(c.complete).toBe(false)
  })

  it('folds by the language of the course, not by German rules', () => {
    const en = profileOf('en').fold
    expect(compareSpoken("We're late", ["we’re late"], en).complete).toBe(true)
  })
})
