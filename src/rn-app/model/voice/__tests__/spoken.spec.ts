import { describe, expect, it } from 'vitest'
import { profileOf } from '../../../../shared/languages/index.js'
import { compareSpoken } from '../spoken.js'

const de = profileOf('de')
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
    const en = profileOf('en')
    expect(compareSpoken("We're late", ["we’re late"], en).complete).toBe(true)
  })

  describe('a sentence turned around or padded', () => {
    it('does not let an extra negation pass for the target', () => {
      const c = compareSpoken('Ich bin müde', ['ich bin nicht müde'], de)
      expect(c.understood).toBe(3)
      expect(c.surplus).toBe(true)
      expect(c.complete).toBe(false)
    })

    it('knows the negations of the profile, stems included', () => {
      expect(compareSpoken('Ich habe Zeit', ['ich habe keine Zeit'], de).complete).toBe(false)
      expect(compareSpoken('Ich habe Zeit', ['ich habe niemals Zeit'], de).complete).toBe(false)
      expect(compareSpoken('I am tired', ['I am never tired'], profileOf('en')).complete).toBe(false)
    })

    it('lets a negation the target has through', () => {
      expect(compareSpoken('Ich bin nicht müde', ['ich bin nicht müde'], de).complete).toBe(true)
      expect(compareSpoken('Ich bin nicht müde', ['ich bin müde'], de).complete).toBe(false)
    })

    it('does not count a sentence with clearly more words than the target as complete', () => {
      const c = compareSpoken('Ich bin müde', ['ich bin müde und ich will jetzt nach Hause gehen'], de)
      expect(c.surplus).toBe(true)
      expect(c.complete).toBe(false)
    })

    it('tolerates a repeated word and a hesitation', () => {
      expect(compareSpoken('Ich bin müde', ['ich ich bin müde'], de).complete).toBe(true)
      expect(compareSpoken('Ich bin müde', ['äh ich bin bin müde'], de).complete).toBe(true)
    })

    it('prefers the alternative without the surplus', () => {
      expect(compareSpoken('Ich bin müde', ['ich bin nicht müde', 'ich bin müde'], de).complete).toBe(true)
    })
  })
})
