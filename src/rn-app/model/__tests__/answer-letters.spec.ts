import { describe, expect, it } from 'vitest'
import type { Exercise } from '../../../shared/content-schema.js'
import { judgeText } from '../../../shared/answer-check.js'
import { SPACE_TILE, dropLastLetter, insertLetter, letterTilesOf, usedTiles } from '../answer-letters.js'

const none: string[] = []
const base = { skill: 'writing' as const, activity: 'writing' as const, items: none, explanation: 'x' }
const fill = (answers: readonly string[], id = 'f-1'): Exercise => ({ ...base, id, type: 'fill', prompt: 'Ich warte am ___.', answers: [...answers], full: 'x' })
const translate = (answers: readonly string[]): Exercise => ({ ...base, id: 't-1', type: 'translate', prompt: 'x', answers: [...answers], full: answers[0] ?? '' })
const dictation = (answers: readonly string[]): Exercise => ({ ...base, id: 'd-1', type: 'dictation', spoken: answers[0] ?? '', answers: [...answers] })
const sorted = (letters: readonly string[]): string => [...letters].sort().join('')
const lit = (text: string, tiles: readonly string[]): string => tiles.filter((_, i) => usedTiles(text, tiles)[i] !== true).join('')

describe('the tiles of a typed answer', () => {
  it('are the exact letters of the word, capitals and repeats kept, nothing added', () => {
    const letters = letterTilesOf(fill(['Bahnhof']), 'de', 's')
    expect(letters?.kind).toBe('exact')
    expect(sorted(letters?.tiles ?? [])).toBe(sorted(['B', 'a', 'h', 'n', 'h', 'o', 'f']))
  })

  it('are never in the order of the word when another order exists, and the same for one showing', () => {
    for (let n = 0; n < 200; n += 1) {
      const first = letterTilesOf(fill(['zum'], `f-${n}`), 'de', 'seed')
      expect(first?.tiles.join('')).not.toBe('zum')
      expect(letterTilesOf(fill(['zum'], `f-${n}`), 'de', 'seed')).toEqual(first)
    }
    expect(letterTilesOf(fill(['aa']), 'de', 's')?.tiles).toEqual(['a', 'a'])
    expect(letterTilesOf(fill(['a']), 'de', 's')?.tiles).toEqual(['a'])
  })

  it('change with the seed: an exercise asked again is mixed again', () => {
    const orders = new Set(Array.from({ length: 12 }, (_, n) => letterTilesOf(fill(['Bahnhof']), 'de', `s${n}`)?.tiles.join('')))
    expect(orders.size).toBeGreaterThan(1)
  })

  it('follow the first accepted answer', () => {
    expect(sorted(letterTilesOf(fill(['gern', 'gerne']), 'de', 's')?.tiles ?? [])).toBe(sorted([...'gern']))
  })

  it('of two words are the letters of both and one space tile, last', () => {
    const tiles = letterTilesOf(fill(['am besten']), 'de', 's')?.tiles ?? []
    expect(tiles.at(-1)).toBe(SPACE_TILE)
    expect(sorted(tiles.slice(0, -1))).toBe(sorted([...'ambesten']))
  })

  it('leave out the marks around a word: a comma, a full stop', () => {
    expect(sorted(letterTilesOf(translate(['Nein, danke']), 'de', 's')?.tiles ?? [])).toBe(sorted([...'Neindanke', SPACE_TILE]))
    expect(sorted(letterTilesOf(fill(['«Bahnhof».']), 'de', 's')?.tiles ?? [])).toBe(sorted([...'Bahnhof']))
  })

  it('keep a mark INSIDE a word as a tile of its own: without it the answer is two words to the check', () => {
    expect(sorted(letterTilesOf(fill(["Dov'è"]), 'it', 's')?.tiles ?? [])).toBe(sorted([...'Dovè', "'"]))
    expect(letterTilesOf(fill(["Dov'è"]), 'it', 's')?.kind).toBe('exact')
    expect(sorted(letterTilesOf(fill(['E-Mail']), 'de', 's')?.tiles ?? [])).toBe(sorted([...'EMail', '-']))
    expect(judgeText('Dovè', ["Dov'è"], { language: 'it' }).verdict).toBe('wrong')
    expect(judgeText("Dov'è", ["Dov'è"], { language: 'it' }).verdict).toBe('right')
  })

  it('of a sentence (three words or more) are only the letters the keyboard hides, per language', () => {
    expect(letterTilesOf(translate(['Ich möchte eine Fahrkarte nach München.']), 'de', 's')).toEqual({ kind: 'special', tiles: ['ä', 'ö', 'ü', 'ß'] })
    expect(letterTilesOf(dictation(['Der Zug kommt.']), 'de', 's')).toEqual({ kind: 'special', tiles: ['ä', 'ö', 'ü', 'ß'] })
    expect(letterTilesOf(translate(['Dove è la stazione?']), 'it', 's')).toEqual({ kind: 'special', tiles: ['à', 'è', 'é', 'ì', 'ò', 'ù'] })
    expect(letterTilesOf(translate(['Where is the station?']), 'en', 's')).toBeNull()
  })

  it('are composed letters even when the content wrote them decomposed', () => {
    expect(letterTilesOf(fill(['für']), 'de', 's')?.tiles).toContain('ü')
  })

  it('exist only for a typed exercise', () => {
    expect(letterTilesOf({ ...base, id: 'g', type: 'gender', noun: 'Zug', answer: 'masculine' }, 'de', 's')).toBeNull()
  })
})

describe('which tiles the text has used', () => {
  const tiles = ['h', 'B', 'o', 'f', 'n', 'a', 'h']

  it('is nothing for an empty field', () => {
    expect(usedTiles('', tiles)).toEqual([false, false, false, false, false, false, false])
  })

  it('takes the first free tile of a repeated letter, then the next', () => {
    expect(usedTiles('Bahn', tiles)).toEqual([true, true, false, false, true, true, false])
    expect(usedTiles('Bahnh', tiles)).toEqual([true, true, false, false, true, true, true])
    expect(usedTiles('hhh', tiles)).toEqual([true, false, false, false, false, false, true])
  })

  it('gives a tile back when its letter is deleted, from the middle too', () => {
    expect(lit('Bahnhof', tiles)).toBe('')
    expect(lit('Bahhof', tiles)).toBe('n')
    expect(lit('ahnhof', tiles)).toBe('B')
  })

  it('follows a text replaced as a whole', () => {
    expect(lit('Hof', tiles)).toBe('Bnah')
    expect(lit('xyz', tiles)).toBe(tiles.join(''))
  })

  it('ignores letters that are not in the word, and marks', () => {
    expect(usedTiles('Bxa!', tiles)).toEqual([false, true, false, false, false, true, false])
  })

  it('matches a capital to its own tile first, and any case when that one is not free', () => {
    expect(usedTiles('b', ['b', 'B'])).toEqual([true, false])
    expect(usedTiles('B', ['b', 'B'])).toEqual([false, true])
    expect(usedTiles('bb', ['b', 'B'])).toEqual([true, true])
    expect(usedTiles('bahn', tiles)).toEqual([true, true, false, false, true, true, false])
    // The later exact letter keeps its tile: the lower-case one typed first does not take it.
    expect(usedTiles('bB', ['B', 'x'])).toEqual([true, false])
  })

  it('reads a composed and a decomposed accent as the same letter', () => {
    const word = ['f', 'ü', 'r']
    expect(usedTiles('für', word)).toEqual([true, true, true])
    expect(usedTiles('für', word)).toEqual([true, true, true])
    expect(usedTiles('città'.normalize('NFD'), ['c', 'i', 't', 't', 'à'])).toEqual([true, true, true, true, true])
  })

  it('takes ae oe ue ss for the tile of ä ö ü ß, as the answer check accepts them', () => {
    expect(lit('Kaese', ['K', 'ä', 's', 'e'])).toBe('')
    expect(lit('groessten', [...'größten'])).toBe('')
    expect(lit('Fussballs', [...'Fußballs'])).toBe('')
    expect(lit('Ueber', [...'Über'])).toBe('')
    expect(judgeText('groessten', ['größten'], { language: 'de' }).verdict).toBe('right-note')
  })

  it('keeps a real u and e on their own tiles when the word has an ü as well', () => {
    expect(lit('Mauerblümchen', [...'Mauerblümchen'])).toBe('')
    expect(lit('Mauer', [...'Mauerblümchen'])).toBe('blümchen')
  })

  it('leaves the accented tile lit when the letter was typed without its accent', () => {
    expect(lit('schon', [...'schön'])).toBe('ö')
    expect(lit('citta', [...'città'])).toBe('à')
  })

  it('takes the apostrophe of the phone keyboard for the tile of the straight one, and the other way round', () => {
    const word = ['D', 'o', 'v', "'", 'è']
    expect(lit("Dov'è", word)).toBe('')
    expect(lit('Dov\u2019è', word)).toBe('')
    expect(lit('Dovè', word)).toBe("'")
    expect(lit("l'", ['l', '\u2019'])).toBe('')
  })

  it('uses the space tile for a space', () => {
    const two = ['a', 'm', 'b', 'e', 's', 't', 'e', 'n', SPACE_TILE]
    expect(usedTiles('am', two).at(-1)).toBe(false)
    expect(usedTiles('am ', two).at(-1)).toBe(true)
    expect(lit('am besten', two)).toBe('')
  })
})

describe('the two writes of a tile', () => {
  it('put a letter at the cursor, over a selection, never past the end', () => {
    expect(insertLetter('Bhn', 'a', { start: 1, end: 1 })).toEqual({ text: 'Bahn', caret: 2 })
    expect(insertLetter('Bxxn', 'a', { start: 1, end: 3 })).toEqual({ text: 'Ban', caret: 2 })
    expect(insertLetter('Bah', 'n', { start: 9, end: 9 })).toEqual({ text: 'Bahn', caret: 4 })
  })

  it('delete the last letter, with its accent when it is decomposed', () => {
    expect(dropLastLetter('Bahn')).toBe('Bah')
    expect(dropLastLetter('fu\u0308')).toBe('f')
    expect(dropLastLetter('für')).toBe('fü')
    expect(dropLastLetter('am ')).toBe('am')
    expect(dropLastLetter('')).toBe('')
  })
})

describe('an accepted answer that is not the one on the tiles', () => {
  it('is still judged right when typed on the keyboard, and dims what it shares', () => {
    const exercise = fill(['zum', 'zu dem'])
    const tiles = letterTilesOf(exercise, 'de', 's')?.tiles ?? []
    expect(judgeText('zu dem', ['zum', 'zu dem'], { language: 'de' }).verdict).toBe('right')
    expect(usedTiles('zu dem', tiles).every((used) => used)).toBe(true)
  })
})
