import { describe, expect, it } from 'vitest'
import { foldWord, nearWord, queryFolds, spelledOut } from '../fold.js'
import { DICTIONARY_ID_PREFIX, isDictionaryId, wikdictKey } from '../ids.js'
import { ContentIdSchema } from '../../content/common.js'
import { IdSchema } from '../../progress.js'
import { cardItemOf } from '../../shard.js'

describe('folding a word for lookup', () => {
  it('lower-cases and drops accents and umlauts, and spells ß as ss', () => {
    expect(foldWord('Schön')).toBe('schon')
    expect(foldWord('schon')).toBe('schon')
    expect(foldWord('Straße')).toBe('strasse')
    expect(foldWord('città')).toBe('citta')
    expect(foldWord('Fährt')).toBe('fahrt')
    expect(foldWord('  Guten   Morgen ')).toBe('guten morgen')
  })

  it('a query spelled with ae, oe, ue is also tried with the vowel alone', () => {
    expect(queryFolds('schoen', 'de')).toEqual(['schoen', 'schon'])
    expect(queryFolds('Maedchen', 'de')).toEqual(['maedchen', 'madchen'])
    expect(queryFolds('fuhr', 'de')).toEqual(['fuhr'])
    // "neue" is a real spelling: it stays the first thing looked for.
    expect(queryFolds('neue', 'de')[0]).toBe('neue')
  })

  it('only in a language that spells umlauts out: the Italian `due` is never looked up as `du`', () => {
    expect(queryFolds('due', 'it')).toEqual(['due'])
    expect(queryFolds('poet', 'en')).toEqual(['poet'])
  })

  it('a word spelled out is what a keyboard without umlauts types', () => {
    expect(spelledOut('schön')).toBe('schoen')
    expect(spelledOut('Mädchen')).toBe('maedchen')
    expect(spelledOut('Pot')).toBe('pot')
  })
})

describe('a word but for what a keyboard makes hard', () => {
  it('drops capitals and writes ß as ss, and keeps accents and umlauts', () => {
    expect(nearWord('Haus')).toBe('haus')
    expect(nearWord('Straße')).toBe('strasse')
    expect(nearWord('STRASSE')).toBe('strasse')
    expect(nearWord('Äpfel')).toBe('äpfel')
    expect(nearWord('Äpfel')).not.toBe(nearWord('Apfel'))
    expect(nearWord('città')).toBe('città')
  })
})

describe('the id of a dictionary word', () => {
  it('names the language, the lemma and the mark of the entry, and nothing we decide: no part of speech', () => {
    expect(wikdictKey('de', 'Hund', 'k3x9ab2')).toBe('wd.de.hund.k3x9ab2')
    expect(wikdictKey('de', 'schön', '0000001')).toBe('wd.de.schoen.0000001')
    expect(wikdictKey('it', 'caldo', 'zzzzzzz')).toBe('wd.it.caldo.zzzzzzz')
  })

  it('an id of the shape used before the first release, with a part of speech, is not a dictionary id', () => {
    expect(isDictionaryId('wd.de.fahren.v.1')).toBe(false)
    expect(isDictionaryId('wd.de.hund.n.k3x9ab2')).toBe(false)
    expect(isDictionaryId('wd.de.hund.k3x9ab2')).toBe(true)
  })

  it('can never be the id of a content item, and fits a card id with its facet', () => {
    const id = wikdictKey('de', 'Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft', 'zzzzzzz')
    expect(id.startsWith(DICTIONARY_ID_PREFIX)).toBe(true)
    expect(ContentIdSchema.safeParse(id).success).toBe(false)
    expect(IdSchema.safeParse(`${id}:idiom-meaning`).success).toBe(true)
    expect(cardItemOf(`${id}:recognise`)).toBe(id)
    expect(isDictionaryId(id)).toBe(true)
    expect(isDictionaryId('hund')).toBe(false)
    expect(isDictionaryId('wd.de..k3x9ab2')).toBe(false)
    expect(isDictionaryId('wd.de.hund.12345678')).toBe(false)
    expect(isDictionaryId('wd.de.hund.123456')).toBe(false)
    expect(isDictionaryId('wd.de.hund.K3X9AB2')).toBe(false)
  })
})
