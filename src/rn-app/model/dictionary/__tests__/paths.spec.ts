import { describe, expect, it } from 'vitest'
import { SearchQuerySchema, WordQuerySchema } from '../../../../shared/dictionary/schema.js'
import { dictionaryPaths } from '../paths.js'

const queryOf = (path: string): Record<string, string> => Object.fromEntries(new URL(`http://hub${path}`).searchParams)

describe('the dictionary requests', () => {
  it('a search is a query the hub accepts, with what was typed kept whole: spaces, an ampersand, an umlaut', () => {
    const path = dictionaryPaths.search({ pair: 'it-de', lang: 'de', q: 'Müll & Co' }, 20)
    expect(path.startsWith('/dictionary/search?')).toBe(true)
    expect(SearchQuerySchema.parse(queryOf(path))).toEqual({ pair: 'it-de', lang: 'de', q: 'Müll & Co', offset: 20, limit: 20 })
  })

  it('a word is asked by its id, a dictionary one or one of ours', () => {
    expect(WordQuerySchema.parse(queryOf(dictionaryPaths.word('it-de', 'wd.de.fahren.k3x9ab2')))).toEqual({ pair: 'it-de', id: 'wd.de.fahren.k3x9ab2' })
    expect(dictionaryPaths.falseFriends('it-de')).toBe('/dictionary/false-friends?pair=it-de')
    expect(dictionaryPaths.sources).toBe('/dictionary/sources')
  })
})
