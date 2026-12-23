import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createDictionary, type Dictionary } from '../service.js'
import { openPack, PackDamaged, type PackHandle } from '../pack.js'
import { SearchQuerySchema, type SearchReply } from '../../../shared/dictionary/schema.js'
import { WIKDICT_SOURCE } from '../../../shared/dictionary/sources.js'
import type { Language } from '../../../shared/content/common.js'
import { idOf, K } from '../../../dictionary-build/__tests__/wikdict-fixture.js'
import { orderContent, packDir, sampleContent } from './fixture.js'
import type { ContentSource } from '../../routes.js'
import type { PackState } from '../../../shared/dictionary/schema.js'
import { wordCardOf } from '../../../shared/dictionary/review-words.js'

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
    expect(ids(search(dictionary().dict, 'de', 'fuhr'))).toEqual([`${K.fahren} form`, `${K.fuhre} prefix`])
    expect(search(dictionary().dict, 'de', 'Hunden').hits[0]).toMatchObject({ id: 'hund', match: 'form' })
  })

  it('a form written as typed comes before a headword that differs by an accent; the headword, with or without its capital, comes first', () => {
    const { dict } = dictionary()
    expect(ids(search(dict, 'de', 'fährt'))).toEqual([`${K.fahren} form`, `${K.fahrt} accent`])
    // Without its capital the headword is still the word typed: it comes before a form, even a form written exactly so.
    expect(ids(search(dict, 'de', 'fahrt'))).toEqual([`${K.fahrt} exact`, `${K.fahren} form`])
    expect(ids(search(dict, 'de', 'Fahrt'))).toEqual([`${K.fahrt} exact`, `${K.fahren} form`])
    // Then the form as typed, then the dative of another noun, written with a capital, whatever its importance.
    expect(ids(search(dict, 'de', 'reise'))).toEqual([`${K.reise} exact`, `${K.reisen} form`, `${K.reis} form`])
    expect(ids(search(dict, 'de', 'Reise'))).toEqual([`${K.reise} exact`, `${K.reis} form`, `${K.reisen} form`])
    // A form typed without its capital stays after the headword typed without its own.
    expect(search(dict, 'de', 'hunde').hits[0]).toMatchObject({ id: 'hund', match: 'form' })
    // A form that only looks like the query (`führe` typed without its umlaut) is still found.
    expect(ids(search(dict, 'de', 'fuhre'))).toEqual([`${K.fuhre} exact`, `${K.fahren} form-accent`])
    // ... and it is not said to be a form: `fuhre` is not written among the forms of fahren, `führe` is.
    expect(search(dict, 'de', 'fuhr').hits[0]).toMatchObject({ id: K.fahren, match: 'form' })
    // A form but for its capital comes before a headword that differs by an accent, whatever its importance.
    expect(ids(search(dict, 'de', 'Führe'))).toEqual([`${K.fahren} form`, `${K.fuhre} accent`])
    // A headword that differs by an accent comes before a form that does, whatever its importance.
    expect(ids(search(dict, 'de', 'fallen'))).toEqual([`${K.fallen} exact`, `${K.faellen} accent`, `${K.fall} form-accent`])
  })

  it('an umlaut is guessed only for a word that is the query spelled out, or that starts with it once spelled out', () => {
    const { dict } = dictionary()
    // `Poet` is not `Pot`, and `Pott` does not start with it.
    expect(ids(search(dict, 'de', 'Poet'))).toEqual([`${K.poet} exact`])
    expect(ids(search(dict, 'de', 'Pot'))).toEqual([`${K.pot} exact`, `${K.pott} prefix`])
    // A word half typed with `oe` or `ae` still lists the word it is the start of.
    expect(ids(search(dict, 'de', 'schoe'))).toEqual([`${K.schoen} prefix`])
    expect(ids(search(dict, 'de', 'maedch'))).toEqual([`${K.maedchen} prefix`, `${K.maedchenname} prefix`])
    // What starts with the letters as typed comes before what starts with them only once an umlaut is spelled out, whatever its importance.
    expect(ids(search(dict, 'de', 'mae'))).toEqual([`${K.maestro} prefix`, `${K.maedchen} prefix`, `${K.maedchenname} prefix`])
    expect(ids(search(dict, 'de', 'mae', { limit: 1, offset: 1 }))).toEqual([`${K.maedchen} prefix`])
    // Italian spells nothing out: `ae` there is two letters.
    expect(ids(search(dict, 'it', 'citt'))).toEqual([`${K.citta} prefix`])
  })

  it('the headword but for a capital or for ß typed ss comes before the form of a more important word', () => {
    const { dict } = dictionary()
    expect(ids(search(dict, 'de', 'haus'))).toEqual([`${K.haus} exact`, `${K.hausen} form`])
    expect(ids(search(dict, 'de', 'strasse'))).toEqual([`${K.strasse} exact`, `${K.strass} form`])
    expect(ids(search(dict, 'de', 'Strasse'))).toEqual([`${K.strasse} exact`, `${K.strass} form`])
  })

  it('a plural that differs from its noun by an umlaut alone is a form of it: typed as written it comes before a verb form that only looks like it', () => {
    const { dict } = dictionary()
    expect(ids(search(dict, 'de', 'Äpfel'))).toEqual([`${K.apfel} form`, `${K.aepfeln} form`])
    // Typed small it is the verb form as written, then the plural but for its capital.
    expect(ids(search(dict, 'de', 'äpfel'))).toEqual([`${K.aepfeln} form`, `${K.apfel} form`])
    expect(ids(search(dict, 'de', 'Apfel'))).toEqual([`${K.apfel} exact`, `${K.aepfeln} form-accent`])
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

describe('the order of a search is one rule, with the pack ready, absent or damaged', () => {
  type State = 'ready' | 'absent' | 'damaged'
  /** `damaged` is a pack that fails at the first question and is closed, as `install.ts` does it. */
  function inState(state: State): Dictionary {
    const packs = new Map<string, PackHandle>()
    let broken = false
    if (state !== 'absent') {
      const dir = packDir()
      for (const name of ['de-it', 'it-de']) {
        const pack = openPack(join(dir, `${name}.sqlite`))
        open.push(pack)
        const fail = (): never => {
          broken = true
          throw new PackDamaged('test')
        }
        packs.set(name, state === 'ready' ? pack : { ...pack, byFolds: fail, byForms: fail, byPrefix: fail, byKey: fail, formFolds: fail })
      }
    }
    const content: ContentSource = orderContent()
    const get = (head: Language, target: Language): PackHandle | null => (broken ? null : (packs.get(`${head}-${target}`) ?? null))
    const stateOf = (head: Language, target: Language): PackState => (get(head, target) !== null ? 'ready' : state === 'absent' ? 'absent' : 'damaged')
    return createDictionary({ content, packs: { get, state: stateOf }, falseFriends: () => FRIENDS })
  }
  const own = (reply: SearchReply): string[] => reply.hits.filter((hit) => hit.source === 'own').map((hit) => `${hit.head} ${hit.match}`)

  it.each(['ready', 'absent', 'damaged'] as const)('our own words stand in the same order with the pack %s', (state) => {
    const dict = inState(state)
    const asks = (q: string): string[] => own(search(dict, 'de', q))
    expect(search(dict, 'de', 'haus').pack).toBe(state)
    expect(asks('haus')).toEqual(['Haus exact'])
    expect(asks('fährt')).toEqual(['fahren form', 'Fahrt accent'])
    expect(asks('fuhr')).toEqual(['fahren form'])
    expect(asks('gefahren')).toEqual(['fahren form'])
    expect(asks('strasse')).toEqual(['Straße exact'])
    expect(asks('Äpfel')).toEqual(['Apfel form'])
    expect(asks('apfel')).toEqual(['Apfel exact'])
    expect(asks('hunde')).toEqual(['Hund form'])
    expect(asks('Maedchen')).toEqual(['Mädchen accent'])
    expect(asks('maedch')).toEqual(['Mädchen prefix'])
    expect(asks('fah')).toEqual(['fahren prefix', 'Fahrt prefix'])
    // Italian spells no umlaut out: `wue` is not the start of `würstel`.
    expect(own(search(dict, 'it', 'wue'))).toEqual([])
    expect(own(search(dict, 'it', 'wur'))).toEqual(['Wurst prefix'])
  })

  it('the first hit is the same word in all three states, and it is ours', () => {
    for (const q of ['haus', 'Fahrt', 'fahrt', 'fährt', 'fuhr', 'strasse', 'Äpfel', 'maedch']) {
      const first = (['ready', 'absent', 'damaged'] as const).map((state) => search(inState(state), 'de', q).hits[0])
      expect(first.map((hit) => `${hit?.source} ${hit?.head} ${hit?.match}`), q).toEqual(Array.from({ length: 3 }, () => `own ${first[0]?.head} ${first[0]?.match}`))
    }
  })

  it('a form typed without its umlaut finds our verb in all three states, after the noun it is but for a capital', () => {
    // The pack writes `ihr fahrt` among the forms; our content only `fährt`, which `fahrt` is but for the umlaut: found either way, and never called a form when it is not written so.
    expect(own(search(inState('ready'), 'de', 'fahrt'))).toEqual(['Fahrt exact', 'fahren form'])
    for (const state of ['absent', 'damaged'] as const) expect(own(search(inState(state), 'de', 'fahrt')), state).toEqual(['Fahrt exact', 'fahren form-accent'])
  })

  it('a regular form our content does not carry is found only with the pack', () => {
    // `ich fahre` is regular: our item carries the irregular present forms (`fährst`, `fährt`), the preterite and the participle.
    expect(own(search(inState('ready'), 'de', 'fahre'))).toEqual(['fahren form'])
    // Without it the verb is still listed, as a word that starts with what was typed.
    expect(own(search(inState('absent'), 'de', 'fahre'))).toEqual(['fahren prefix'])
    expect(own(search(inState('damaged'), 'de', 'fahre'))).toEqual(['fahren prefix'])
  })

  it('with the pack, ours come first within a place and the pack fills in the rest', () => {
    const reply = search(inState('ready'), 'de', 'haus')
    expect(reply.hits.map((hit) => `${hit.source} ${hit.head} ${hit.match}`)).toEqual(['own Haus exact', 'wikdict hausen form'])
    expect(search(inState('ready'), 'de', 'Äpfel').hits.map((hit) => `${hit.source} ${hit.head} ${hit.match}`)).toEqual(['own Apfel form', 'wikdict äpfeln form'])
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
    // Only the card the phone builds for a dictionary word (`wordCardOf`): there is no produce card.
    expect(reply.word.reviewKeys).toEqual([wordCardOf(K.fahrt)])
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
    expect(dict.word({ pair: 'it-de', id: idOf('de', 'Gabe', 'deu/Gabe__Substantiv__1') })).toMatchObject({ found: true, word: { reviewWord: { meaning: 'dono' } } })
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
    expect(dict.word({ pair: 'it-de', id: idOf('de', 'kalt', 'deu/kalt__Adjektiv__1') })).toMatchObject({ found: true, word: { falseFriend: { id: 'kalt-caldo', means: 'freddo' } } })
    expect(dict.word({ pair: 'it-de', id: idOf('it', 'caldo', 'ita/caldo__agg__1') })).toMatchObject({ found: true, word: { falseFriend: { id: 'kalt-caldo', said: 'warm, heiß' } } })
    expect(dict.word({ pair: 'it-de', id: K.fahrt })).toMatchObject({ found: true, word: { falseFriend: null } })
  })

  it('lists the false friends with the id of the page of each word: the dictionary entry, null when no page exists', () => {
    const kalt = idOf('de', 'kalt', 'deu/kalt__Adjektiv__1')
    expect(dictionary().dict.falseFriends('it-de')).toEqual([{ ...FRIENDS.entries[0], wordId: kalt }])
    expect(dictionary(false).dict.falseFriends('it-de')).toEqual([{ ...FRIENDS.entries[0], wordId: null }])
    expect(dictionary().dict.falseFriends('en-it')).toEqual([])
  })

  it('a short start of a word is sorted once: asked again, the pack runs no statement', () => {
    const pack = dictionary().packs.get('de-it')
    if (pack === undefined) throw new Error('no pack')
    const before = pack.statementsRun()
    const first = pack.byPrefix('f', 5, 0)
    expect(pack.byPrefix('f', 5, 0)).toEqual(first)
    expect(pack.statementsRun()).toBe(before + 1)
    // Another page, and a longer start (a narrow index range), are questions of their own.
    pack.byPrefix('f', 5, 5)
    pack.byPrefix('fah', 5, 0)
    pack.byPrefix('fah', 5, 0)
    expect(pack.statementsRun()).toBe(before + 4)
  })

  it('a word in neither source is not found; without the pack the reply says so', () => {
    expect(dictionary().dict.word({ pair: 'it-de', id: 'wd.de.nirgendwo.0000001' })).toEqual({ found: false, full: true, pack: 'ready' })
    expect(dictionary(false).dict.word({ pair: 'it-de', id: K.fahrt })).toEqual({ found: false, full: false, pack: 'absent' })
    expect(dictionary().dict.word({ pair: 'it-de', id: 'wd.en.dog.0000001' })).toEqual({ found: false, full: true, pack: 'ready' })
  })
})
