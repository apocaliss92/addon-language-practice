import { describe, expect, it } from 'vitest'
import { foldWord, queryFolds } from '../fold.js'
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
    expect(queryFolds('schoen')).toEqual(['schoen', 'schon'])
    expect(queryFolds('Maedchen')).toEqual(['maedchen', 'madchen'])
    expect(queryFolds('fuhr')).toEqual(['fuhr'])
    // "neue" is a real spelling: it stays the first thing looked for.
    expect(queryFolds('neue')[0]).toBe('neue')
  })
})

describe('the id of a dictionary word', () => {
  it('names the language, the lemma, the part of speech and the mark of the entry', () => {
    expect(wikdictKey('de', 'Hund', 'noun', 'k3x9ab2')).toBe('wd.de.hund.n.k3x9ab2')
    expect(wikdictKey('de', 'schön', 'adjective', '0000001')).toBe('wd.de.schoen.adj.0000001')
    expect(wikdictKey('it', 'caldo', 'other', 'zzzzzzz')).toBe('wd.it.caldo.x.zzzzzzz')
  })

  it('can never be the id of a content item, and fits a card id with its facet', () => {
    const id = wikdictKey('de', 'Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft', 'noun', 'zzzzzzz')
    expect(id.startsWith(DICTIONARY_ID_PREFIX)).toBe(true)
    expect(ContentIdSchema.safeParse(id).success).toBe(false)
    expect(IdSchema.safeParse(`${id}:idiom-meaning`).success).toBe(true)
    expect(cardItemOf(`${id}:recognise`)).toBe(id)
    expect(isDictionaryId(id)).toBe(true)
    expect(isDictionaryId('hund')).toBe(false)
    expect(isDictionaryId('wd.de..n.1')).toBe(false)
    expect(isDictionaryId('wd.de.hund.n.123456789')).toBe(false)
    expect(isDictionaryId('wd.de.hund.n.K3')).toBe(false)
  })
})
