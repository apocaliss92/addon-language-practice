import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createDictionary, type Dictionary } from '../service.js'
import { openPack, type PackHandle } from '../pack.js'
import { SearchQuerySchema, type SearchReply } from '../../../shared/dictionary/schema.js'
import { WIKDICT_SOURCE } from '../../../shared/dictionary/sources.js'
import type { Language } from '../../../shared/content/common.js'
import { idOf, K } from '../../../dictionary-build/__tests__/wikdict-fixture.js'
import { packDir, sampleContent } from './fixture.js'

const FRIENDS = { schemaVersion: 1 as const, pair: 'it-de', entries: [{ id: 'kalt-caldo', word: 'kalt', looksLike: 'caldo', means: 'freddo', said: 'warm, heiß' }] }

const open: PackHandle[] = []
afterEach(() => {
  for (const pack of open.splice(0)) pack.close()
})

function dictionary(withPacks = true): { readonly dict: Dictionary; readonly packs: Map<string, PackHandle> } {
  const packs = new Map<string, PackHandle>()
  if (withPacks) {
    const dir = packDir()
    for (const name of ['de-it', 'it-de']) {
      const pack = openPack(join(dir, `${name}.sqlite`))
      packs.set(name, pack)
      open.push(pack)
    }
  }
  const dict = createDictionary({ content: sampleContent(), packs: { get: (head: Language, target: Language) => packs.get(`${head}-${target}`) ?? null, state: (head: Language, target: Language) => (packs.has(`${head}-${target}`) ? 'ready' : 'absent') }, falseFriends: (pair) => (pair === 'it-de' ? FRIENDS : null) })
  return { dict, packs }
}

const search = (dict: Dictionary, lang: string, q: string, more: { offset?: number; limit?: number } = {}): SearchReply => dict.search(SearchQuerySchema.parse({ pair: 'it-de', lang, q, ...more }))
const ids = (reply: SearchReply): string[] => reply.hits.map((hit) => `${hit.id} ${hit.match}`)

describe('searching the dictionary', () => {
  it('our item wins over the dictionary entry of the same word and carries its level', () => {
    const reply = search(dictionary().dict, 'de', 'Hund')
    expect(reply.full).toBe(true)
    expect(reply.hits[0]).toEqual({ id: 'hund', source: 'own', lang: 'de', head: 'Hund', pos: 'noun', genders: ['masculine'], gloss: 'cane', level: 'A1', match: 'exact' })
    // The dictionary's entries of the same noun, with and without an entry in the source, are not listed a second time.
    expect(ids(reply)).toEqual(['hund exact'])
  })

  it('an inflected form finds its headword', () => {
    expect(ids(search(dictionary().dict, 'de', 'fuhr'))).toEqual([`${K.fahren} form`])
    expect(search(dictionary().dict, 'de', 'Hunden').hits[0]).toMatchObject({ id: 'hund', match: 'form' })
  })

  it('a form written as typed comes before a headword that only looks like it; the headword typed with its capital comes first', () => {
    const { dict } = dictionary()
    expect(ids(search(dict, 'de', 'fährt'))).toEqual([`${K.fahren} form`, `${K.fahrt} accent`])
    expect(ids(search(dict, 'de', 'fahrt'))).toEqual([`${K.fahren} form`, `${K.fahrt} exact`])
    expect(ids(search(dict, 'de', 'Fahrt'))).toEqual([`${K.fahrt} exact`, `${K.fahren} form`])
    // Typed small it is the verb form; the dative of another noun, written with a capital, comes last whatever its importance.
    expect(ids(search(dict, 'de', 'reise'))).toEqual([`${K.reisen} form`, `${K.reise} exact`, `${K.reis} form`])
    expect(ids(search(dict, 'de', 'Reise'))).toEqual([`${K.reise} exact`, `${K.reis} form`, `${K.reisen} form`])
    // A form typed without its capital stays after the headword typed without its own.
    expect(search(dict, 'de', 'hunde').hits[0]).toMatchObject({ id: 'hund', match: 'form' })
    // A form that only looks like the query (`führe` typed without its umlaut) is still found.
    expect(ids(search(dict, 'de', 'fuhre'))).toEqual([`${K.fahren} form`])
  })

  it('an umlaut is guessed only for a word that is the query spelled out, and never for the words that start with it', () => {
    const { dict } = dictionary()
    // `Poet` is not `Pot`, and `Pott` does not start with it.
    expect(ids(search(dict, 'de', 'Poet'))).toEqual([`${K.poet} exact`])
    expect(ids(search(dict, 'de', 'Pot'))).toEqual([`${K.pot} exact`, `${K.pott} prefix`])
    expect(ids(search(dict, 'de', 'schoe'))).toEqual([])
  })

  it('a word whose every sense is no longer in use comes after its homograph and is marked', () => {
    const reply = search(dictionary().dict, 'de', 'Gift')
    expect(ids(reply)).toEqual([`${K.gift} exact`, `${K.giftOld} exact`])
    expect(reply.hits.map((hit) => hit.archaic ?? false)).toEqual([false, true])
  })

  it('says whether the language has inflected forms, so a form that finds nothing is not read as a word that does not exist', () => {
    const { dict } = dictionary()
    expect(search(dict, 'de', 'fuhr')).toMatchObject({ full: true, inflected: true })
    expect(search(dict, 'it', 'cani')).toEqual({ hits: [], nextOffset: null, full: true, pack: 'ready', inflected: false })
  })

  it('forgives accents and umlauts, the exact spelling first', () => {
    const { dict } = dictionary()
    expect(ids(search(dict, 'de', 'schon'))).toEqual([`${K.schon} exact`, `${K.schoen} accent`])
    expect(ids(search(dict, 'de', 'schön'))).toEqual([`${K.schoen} exact`, `${K.schon} accent`])
    expect(ids(search(dict, 'de', 'schoen'))).toEqual([`${K.schoen} accent`])
    expect(ids(search(dict, 'it', 'citta'))).toEqual([`${K.citta} accent`])
  })

  it('lists words that start with what was typed by importance, in pages', () => {
    const { dict } = dictionary()
    expect(ids(search(dict, 'de', 'fah'))).toEqual([`${K.fahren} prefix`, `${K.fahrt} prefix`])
    const first = search(dict, 'de', 'fah', { limit: 1 })
    expect(ids(first)).toEqual([`${K.fahren} prefix`])
    expect(first.nextOffset).toBe(1)
    const second = search(dict, 'de', 'fah', { limit: 1, offset: 1 })
    expect(ids(second)).toEqual([`${K.fahrt} prefix`])
    expect(search(dict, 'de', 'fah', { limit: 1, offset: second.nextOffset ?? 2 }).hits).toEqual([])
  })

  it('typed in the known language, our item is found through its meaning, before the dictionary entry', () => {
    const reply = search(dictionary().dict, 'it', 'cane')
    expect(ids(reply)).toEqual(['hund exact', `${K.cane} exact`])
    expect(reply.hits[0]).toMatchObject({ lang: 'de', head: 'Hund', gloss: 'cane' })
    expect(reply.hits[1]).toMatchObject({ lang: 'it', head: 'cane', gloss: 'Hund' })
  })

  it('without the pack our own words still answer and the reply says the dictionary is not complete', () => {
    const { dict } = dictionary(false)
    const own = search(dict, 'de', 'Hund')
    expect(ids(own)).toEqual(['hund exact'])
    expect(own.full).toBe(false)
    expect(search(dict, 'de', 'fahren')).toEqual({ hits: [], nextOffset: null, full: false, pack: 'absent', inflected: false })
  })

  it('runs the same few statements whatever the number of hits', () => {
    const { dict, packs } = dictionary()
    const pack = packs.get('de-it')
    if (pack === undefined) throw new Error('no pack')
    const before = pack.statementsRun()
    search(dict, 'de', 'f', { limit: 50 })
    expect(pack.statementsRun() - before).toBeLessThanOrEqual(3)
  })

  it('refuses a language that is not of the pair, an empty or an overlong query, and a page past the bound', () => {
    const parse = (value: unknown): boolean => SearchQuerySchema.safeParse(value).success
    expect(parse({ pair: 'it-de', lang: 'de', q: 'Hund' })).toBe(true)
    expect(parse({ pair: 'it-de', lang: 'en', q: 'dog' })).toBe(false)
    expect(parse({ pair: 'it-de', lang: 'de', q: '   ' })).toBe(false)
    expect(parse({ pair: 'it-de', lang: 'de', q: 'x'.repeat(65) })).toBe(false)
    expect(parse({ pair: 'it-de', lang: 'de', q: 'a', offset: '501' })).toBe(false)
    expect(parse({ pair: 'it-de', lang: 'de', q: 'a', limit: '51' })).toBe(false)
    expect(parse({ pair: 'nope', lang: 'de', q: 'a' })).toBe(false)
  })
})

describe('the page of a word', () => {
  it('one of our words carries the item, its review cards, what the dictionary adds and the idioms it is in', () => {
    const reply = dictionary().dict.word({ pair: 'it-de', id: 'hund' })
    if (!reply.found) throw new Error('not found')
    expect(reply.word).toMatchObject({ id: 'hund', source: 'own', lang: 'de', head: 'Hund', level: 'A1', genders: ['masculine'], forms: { plural: 'Hunde' }, reviewWord: null, credit: WIKDICT_SOURCE.id })
    expect(reply.word.item).toMatchObject({ id: 'hund', term: 'Hund' })
    expect(reply.word.examples).toEqual([{ text: 'Der Hund schläft.', translation: 'Il cane dorme.' }])
    expect(reply.word.reviewKeys).toEqual(['hund:recognise', 'hund:produce', 'hund:gender', 'hund:plural'])
    expect(reply.word.more.map((sense) => sense.translations)).toEqual([['cane', 'cagna'], ['cane', 'canaglia'], ['segugio']])
    expect(reply.word.idioms).toEqual([{ id: 'hund-begraben', term: 'Da liegt der Hund begraben', meaning: 'Ecco il vero problema', level: 'A1' }])
  })

  it('one of our words with no pack installed is credited to nobody else', () => {
    const reply = dictionary(false).dict.word({ pair: 'it-de', id: 'hund' })
    expect(reply).toMatchObject({ found: true, full: false, word: { more: [], credit: null } })
  })

  it('a dictionary word of the learned language can be put in review, with what the card needs', () => {
    const reply = dictionary().dict.word({ pair: 'it-de', id: K.fahrt })
    if (!reply.found) throw new Error('not found')
    expect(reply.word).toMatchObject({ source: 'wikdict', lang: 'de', head: 'Fahrt', pos: 'noun', genders: ['feminine'], item: null, level: null, credit: 'wikdict' })
    expect(reply.word.reviewKeys).toEqual([`${K.fahrt}:recognise`, `${K.fahrt}:produce`])
    expect(reply.word.reviewWord).toEqual({ term: 'Fahrt', meaning: 'viaggio, corsa', pos: 'noun', gender: 'feminine' })
    const fahren = dictionary().dict.word({ pair: 'it-de', id: K.fahren })
    expect(fahren).toMatchObject({ found: true, word: { forms: { present: 'fährt', preterite: 'fuhr', participle: 'gefahren' } } })
  })

  it('a word no longer in use is shown and cannot be put in review; a card never asks a sense no longer in use', () => {
    const { dict } = dictionary()
    const old = dict.word({ pair: 'it-de', id: K.giftOld })
    if (!old.found) throw new Error('not found')
    expect(old.word.senses).toEqual([{ gloss: 'veraltet: Geschenk', translations: ['regalo'], archaic: true }])
    expect(old.word).toMatchObject({ reviewKeys: [], reviewWord: null })
    expect(dict.word({ pair: 'it-de', id: K.gift })).toMatchObject({ found: true, word: { reviewWord: { meaning: 'veleno, tossico' } } })
    expect(dict.word({ pair: 'it-de', id: idOf('de', 'Gabe', 'noun', 'deu/Gabe__Substantiv__1') })).toMatchObject({ found: true, word: { reviewWord: { meaning: 'dono' } } })
  })

  it('an article or a pronoun has no gender and no list of the idioms it happens to be in', () => {
    const { dict } = dictionary()
    expect(dict.word({ pair: 'it-de', id: K.derPronoun })).toMatchObject({ found: true, word: { pos: 'pronoun', genders: [], idioms: [], reviewWord: { term: 'der', meaning: 'quello, questo', pos: 'pronoun' } } })
    expect(dict.word({ pair: 'it-de', id: K.derArticle })).toMatchObject({ found: true, word: { pos: 'article', genders: [], idioms: [] } })
  })

  it('a word of the known language is shown and cannot be reviewed', () => {
    const reply = dictionary().dict.word({ pair: 'it-de', id: K.cane })
    expect(reply).toMatchObject({ found: true, word: { lang: 'it', head: 'cane', reviewKeys: [], reviewWord: null } })
  })

  it('warns about a false friend on both words', () => {
    const { dict } = dictionary()
    expect(dict.word({ pair: 'it-de', id: idOf('de', 'kalt', 'adjective', 'deu/kalt__Adjektiv__1') })).toMatchObject({ found: true, word: { falseFriend: { id: 'kalt-caldo', means: 'freddo' } } })
    expect(dict.word({ pair: 'it-de', id: idOf('it', 'caldo', 'adjective', 'ita/caldo__agg__1') })).toMatchObject({ found: true, word: { falseFriend: { id: 'kalt-caldo', said: 'warm, heiß' } } })
    expect(dict.word({ pair: 'it-de', id: K.fahrt })).toMatchObject({ found: true, word: { falseFriend: null } })
  })

  it('a word in neither source is not found; without the pack the reply says so', () => {
    expect(dictionary().dict.word({ pair: 'it-de', id: 'wd.de.nirgendwo.n.1' })).toEqual({ found: false, full: true, pack: 'ready' })
    expect(dictionary(false).dict.word({ pair: 'it-de', id: K.fahrt })).toEqual({ found: false, full: false, pack: 'absent' })
    expect(dictionary().dict.word({ pair: 'it-de', id: 'wd.en.dog.n.1' })).toEqual({ found: false, full: true, pack: 'ready' })
  })
})
