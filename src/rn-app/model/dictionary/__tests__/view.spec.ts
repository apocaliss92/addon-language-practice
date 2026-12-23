import { describe, expect, it } from 'vitest'
import type { FalseFriendEntry, SearchHit, Sense } from '../../../../shared/dictionary/schema.js'
import { WIKDICT_SOURCE } from '../../../../shared/dictionary/sources.js'
import { translatorFor } from '../../../i18n/index.js'
import type { SearchRequest, SearchState } from '../search.js'
import { allViewOf, creditOf, createFriendsKeeper, friendOnCard, friendTargetOf, hitDescriptionOf, idiomsViewOf, localiseTags, missingViewOf, removeConfirmOf, removeOffered, searchInsteadOf, senseLinesOf, sourceLinksOf, sourceTextOf, type AllInput, type IdiomSide } from '../view.js'

const it_ = translatorFor('it')
const en = translatorFor('en')
const request: SearchRequest = { pair: 'it-de', lang: 'de', q: 'zzz' }
const hit = (over: Partial<SearchHit>): SearchHit => ({ id: 'hund', source: 'own', lang: 'de', head: 'Hund', pos: 'noun', genders: ['masculine'], gloss: 'cane', level: 'A1', match: 'exact', ...over })
const answered = (hits: readonly SearchHit[], over: Partial<Extract<SearchState, { kind: 'answered' }>> = {}): SearchState => ({ kind: 'answered', request, hits, nextOffset: null, pack: 'ready', inflected: true, more: 'idle', ...over })
const decks = (over: Partial<IdiomSide> = {}): IdiomSide => ({ state: 'ready', failed: [], found: 0, ...over })
const input = (over: Partial<AllInput>): AllInput => ({ query: 'zzz', typing: 'de', online: true, search: answered([]), phoneHits: 0, idioms: decks(), ...over })

describe('what "Tutto" shows', () => {
  it('asks for a word while nothing is typed, and waits while the hub has not answered what is typed now', () => {
    expect(allViewOf(input({ query: null }))).toEqual({ kind: 'prompt' })
    expect(allViewOf(input({ search: { kind: 'waiting', request } }))).toEqual({ kind: 'searching' })
    expect(allViewOf(input({ query: 'hund' }))).toEqual({ kind: 'searching' })
    expect(allViewOf(input({ typing: 'it' }))).toEqual({ kind: 'searching' })
  })

  it('says "no such word" only when the idioms answered too', () => {
    expect(allViewOf(input({}))).toMatchObject({ kind: 'results', from: 'hub', words: false, empty: 'no-word', idioms: null })
    expect(allViewOf(input({ search: answered([], { pack: 'absent' }) }))).toMatchObject({ empty: 'pack-absent', pack: null })
    expect(allViewOf(input({ search: answered([], { inflected: false }) }))).toMatchObject({ empty: 'no-form' })
  })

  it('keeps waiting, with no word found, while the idioms are still loading', () => {
    expect(allViewOf(input({ idioms: decks({ state: 'loading' }) }))).toEqual({ kind: 'searching' })
  })

  it('never ends in "no such word" when the idioms could not be read: it says so and offers to read them again', () => {
    const failed = allViewOf(input({ idioms: decks({ state: 'failed', failed: ['A1', 'A2'] }) }))
    expect(failed).toMatchObject({ kind: 'results', words: false, empty: 'words-only', idioms: { kind: 'failed' } })
    const partial = allViewOf(input({ idioms: decks({ state: 'partial', failed: ['B1'] }) }))
    expect(partial).toMatchObject({ kind: 'results', empty: 'words-only', idioms: { kind: 'partial', levels: ['B1'] } })
  })

  it('shows the words at once, and still says what is missing of the idioms', () => {
    expect(allViewOf(input({ search: answered([hit({})]), idioms: decks({ state: 'loading' }) }))).toMatchObject({ kind: 'results', words: true, empty: null, idioms: { kind: 'loading' } })
    expect(allViewOf(input({ search: answered([hit({})]), idioms: decks({ state: 'partial', failed: ['A2'] }) }))).toMatchObject({ words: true, empty: null, idioms: { kind: 'partial', levels: ['A2'] } })
    expect(allViewOf(input({ idioms: decks({ found: 2 }) }))).toMatchObject({ words: false, empty: null, idioms: null })
  })

  it('names a dictionary that is not installed or unreadable above what was found', () => {
    expect(allViewOf(input({ search: answered([hit({})], { pack: 'damaged' }) }))).toMatchObject({ pack: 'damaged' })
    expect(allViewOf(input({ search: answered([hit({})]) }))).toMatchObject({ pack: null })
  })

  it('credits the source only when its data is on screen', () => {
    expect(allViewOf(input({ search: answered([hit({})]) }))).toMatchObject({ credited: false })
    expect(allViewOf(input({ search: answered([hit({ id: 'wd.de.x.1', source: 'wikdict' })]) }))).toMatchObject({ credited: true })
  })

  it('answers from the phone while offline, without a retry, and never asks the hub', () => {
    expect(allViewOf(input({ online: false, search: { kind: 'idle' }, phoneHits: 3 }))).toMatchObject({ kind: 'results', from: 'offline', retry: false, words: true, empty: null, credited: false })
    expect(allViewOf(input({ online: false, search: { kind: 'idle' } }))).toMatchObject({ from: 'offline', words: false, empty: 'phone' })
    // An answer of before the connection went is not what is on screen: nothing of the installed dictionary is credited.
    expect(allViewOf(input({ online: false, search: answered([hit({ id: 'wd.de.x.1', source: 'wikdict' })]) }))).toMatchObject({ from: 'offline', words: false, credited: false })
  })

  it('tells a hub that does not answer (retry) from one that refuses the query (no retry)', () => {
    expect(allViewOf(input({ search: { kind: 'failed', request, why: 'unreachable' }, phoneHits: 1 }))).toMatchObject({ from: 'unreachable', retry: true, words: true })
    expect(allViewOf(input({ search: { kind: 'failed', request, why: 'refused' } }))).toMatchObject({ from: 'refused', retry: false, empty: 'phone' })
    expect(it_('dict.from.refused')).not.toBe(it_('dict.from.unreachable'))
  })
})

describe('what the idioms filter shows', () => {
  it('tells loading, failed, empty, no match and the list apart', () => {
    expect(idiomsViewOf(decks({ state: 'loading' }), ['A1', 'A2'])).toEqual({ kind: 'loading' })
    expect(idiomsViewOf(decks({ state: 'failed' }), [])).toEqual({ kind: 'failed' })
    expect(idiomsViewOf(decks({ state: 'empty' }), [])).toEqual({ kind: 'empty' })
    expect(idiomsViewOf(decks({ found: 0 }), ['A1', 'A2'])).toEqual({ kind: 'list', levels: ['A1', 'A2'], partial: null, none: true })
    expect(idiomsViewOf(decks({ found: 4 }), ['A1', 'A2'])).toEqual({ kind: 'list', levels: ['A1', 'A2'], partial: null, none: false })
  })

  it('names the levels that could not be read, in the order of the levels', () => {
    expect(idiomsViewOf(decks({ state: 'partial', failed: ['B1', 'A2'], found: 3 }), [])).toEqual({ kind: 'list', levels: [], partial: ['A2', 'B1'], none: false })
  })
})

describe('a row of the false friends', () => {
  const entry: FalseFriendEntry = { id: 'kalt', word: 'kalt', looksLike: 'caldo', means: 'freddo', said: 'warm, heiß', wordId: 'kalt' }
  it('opens the word when the hub names its page, and looks the word up when it has none', () => {
    expect(friendTargetOf(entry)).toEqual({ kind: 'word', id: 'kalt' })
    expect(friendTargetOf({ ...entry, wordId: null })).toEqual({ kind: 'search', text: 'kalt' })
  })

  it('warns on a review card only once the answer is shown', () => {
    expect(friendOnCard([entry], 'Kalt', false)).toBeNull()
    expect(friendOnCard([entry], 'Kalt', true)).toEqual(entry)
    expect(friendOnCard([entry], 'warm', true)).toBeNull()
  })
})

describe('a word that cannot be shown', () => {
  it('is looked up by the word a row kept when the hub has no page for the id any more, never when the hub was not heard', () => {
    expect(searchInsteadOf('ready', 'kalt')).toBe('kalt')
    expect(searchInsteadOf('absent', 'kalt')).toBe('kalt')
    expect(searchInsteadOf('ready', null)).toBeNull()
    expect(searchInsteadOf('failed', 'kalt')).toBeNull()
    expect(searchInsteadOf('offline', 'kalt')).toBeNull()
  })

  it('offers to try again only when the hub did not answer', () => {
    expect(missingViewOf('failed')).toEqual({ icon: 'wifi-off', body: 'word.missing.failed', retry: true })
    expect(missingViewOf('offline')).toEqual({ icon: 'wifi-off', body: 'word.missing.offline', retry: false })
    expect(missingViewOf('ready')).toEqual({ icon: 'book-a', body: 'word.missing.ready', retry: false })
    expect(missingViewOf('absent').retry).toBe(false)
    expect(missingViewOf('damaged').body).toBe('word.missing.damaged')
  })
})

describe('taking a word out of review', () => {
  it('is offered on the full page only, and only for a dictionary word', () => {
    expect(removeOffered({ kind: 'in', removable: true, strength: 'new' }, true)).toBe(true)
    expect(removeOffered({ kind: 'in', removable: true, strength: 'new' }, false)).toBe(false)
    expect(removeOffered({ kind: 'in', removable: false, strength: 'new' }, true)).toBe(false)
    expect(removeOffered({ kind: 'none' }, true)).toBe(false)
  })

  it('asks first, with both buttons in the language of the screen', () => {
    expect(removeConfirmOf(it_, 'fahren')).toEqual({ title: 'Togliere «fahren» dal ripasso?', message: it_('word.removeBody'), confirmLabel: 'Togli dal ripasso', cancelLabel: 'Annulla', destructive: true })
    expect(removeConfirmOf(en, 'fahren').cancelLabel).toBe('Cancel')
  })
})

describe('the meanings of a word', () => {
  const senses: readonly Sense[] = [
    { gloss: 'sich fortbewegen', translations: ['andare', 'viaggiare (dated)'] },
    { gloss: 'nur eine Definition', translations: [] },
    { gloss: null, translations: ['guidare'], archaic: true },
  ]

  it('never shows a definition alone: a sense without a translation is left out', () => {
    expect(senseLinesOf(senses, { glossLang: 'de', uiLang: 'it', fallback: 'Italiano' }, it_).map((line) => line.translations)).toEqual(['andare, viaggiare (antiquato)', 'guidare'])
  })

  it('marks a definition that is not in the language of the screen as the source’s own', () => {
    expect(senseLinesOf(senses, { glossLang: 'de', uiLang: 'it', fallback: 'Italiano' }, it_)[0]?.label).toBe('Definizione in tedesco: sich fortbewegen')
    expect(senseLinesOf(senses, { glossLang: 'de', uiLang: 'en', fallback: 'Italian' }, en)[0]?.label).toBe('Definition in German: sich fortbewegen')
    expect(senseLinesOf([{ gloss: 'muoversi', translations: ['fahren'] }], { glossLang: 'it', uiLang: 'it', fallback: 'Tedesco' }, it_)[0]?.label).toBe('muoversi')
  })

  it('says a sense is no longer in use, and names the language of the translations when the source defines nothing', () => {
    expect(senseLinesOf(senses, { glossLang: 'de', uiLang: 'it', fallback: 'Italiano' }, it_)[1]?.label).toBe('Italiano · non più in uso')
  })
})

describe('the tags the source writes in English', () => {
  it('are said in the language of the screen', () => {
    expect(localiseTags('viaggiare (dated), cazzo (vulgar)', it_)).toBe('viaggiare (antiquato), cazzo (volgare)')
    expect(localiseTags('truck (US), lorry (UK)', it_)).toBe('truck (USA), lorry (Regno Unito)')
    expect(localiseTags('merda (volg.)', en)).toBe('merda (vulgar)')
    expect(localiseTags('old (dated)', en)).toBe('old (dated)')
  })

  it('are never shown as the source wrote them: every label the packs hold has a text, in both languages of the app', () => {
    expect(localiseTags('(coll.) alter Kanten', it_)).toBe('(colloquiale) alter Kanten')
    expect(localiseTags('dünn (membrane)', it_)).toBe('dünn (membrana)')
    expect(localiseTags('Farbstoff (soluble colorant)', it_)).toBe('Farbstoff (colorante solubile)')
    expect(localiseTags('fare il check-in (at a hotel)', it_)).toBe('fare il check-in (in albergo)')
    expect(localiseTags('(adj.) (cook.) unverzichtbar', it_)).toBe('(agg.) (cucina) unverzichtbar')
    expect(localiseTags('Farbstoff (soluble colorant)', en)).toBe('Farbstoff (soluble colourant)')
  })

  it('take out what the source left in parentheses that is no part of the translation: sense numbers, markup, notes in another script', () => {
    expect(localiseTags('provare (7)', it_)).toBe('provare')
    expect(localiseTags('inciampo (2,3)', it_)).toBe('inciampo')
    expect(localiseTags('focolaio (10) (11)', it_)).toBe('focolaio')
    expect(localiseTags('ascendenza (it)', it_)).toBe('ascendenza')
    expect(localiseTags('padella (!)', it_)).toBe('padella')
    expect(localiseTags('corrente, (в помещение) - spiffero, (в море) - corso', it_)).toBe('corrente, spiffero, corso')
    expect(localiseTags('contatto, aggancio (розетка) - presa elettrica', it_)).toBe('contatto, aggancio presa elettrica')
    expect(localiseTags('cose connesse (or connessi according to the gender)', it_)).toBe('cose connesse')
  })

  it('leave every other parenthesis as the source wrote it', () => {
    expect(localiseTags('(mit Gewalt) nehmen', it_)).toBe('(mit Gewalt) nehmen')
    expect(localiseTags('venir(e) fuori', it_)).toBe('venir(e) fuori')
    expect(localiseTags('cose (idee, concetti, etc.) connesse', it_)).toBe('cose (idee, concetti, etc.) connesse')
    expect(localiseTags('essere  sommerso (da)', it_)).toBe('essere  sommerso (da)')
    expect(localiseTags('andare (in macchina)', it_)).toBe('andare (in macchina)')
    expect(localiseTags('dated', it_)).toBe('dated')
  })
})

describe('why a word was found', () => {
  it('claims a form only for a form: a match that needed the accents set aside says so', () => {
    expect(hitDescriptionOf(hit({ match: 'form', gloss: 'andare' }), 'fuhr', it_)).toBe('«fuhr» è una sua forma · andare')
    const loose = hitDescriptionOf(hit({ match: 'form-accent', gloss: 'guidare' }), 'fuhr', it_)
    expect(loose).toContain('guidare')
    expect(loose).not.toContain('è una sua forma')
    expect(loose).toContain('senza accenti')
  })

  it('says a word no longer in use, and maps the tags of the meaning', () => {
    expect(hitDescriptionOf(hit({ archaic: true, gloss: 'x' }), 'x', it_)).toBe('non più in uso · x')
    expect(hitDescriptionOf(hit({ gloss: 'old (dated)' }), 'x', it_)).toBe('old (antiquato)')
  })
})

describe('the sources', () => {
  it('are credited in the language of the screen, with the licence named as the licence names itself', () => {
    expect(creditOf('wikdict', it_)).toBe('Dati del dizionario: WikDict (wikdict.com), da Wiktionary tramite DBnary, con licenza CC BY-SA 4.0.')
    expect(creditOf('wikdict', en)).toBe(WIKDICT_SOURCE.credit)
    expect(creditOf(null, it_)).toBeNull()
    expect(creditOf('own', it_)).toBeNull()
  })

  it('say origin and changes in the language of the screen, and keep the hub’s text for a source the app does not know', () => {
    const text = sourceTextOf(WIKDICT_SOURCE, it_)
    expect(text.credit).toBe(creditOf('wikdict', it_))
    expect(text.origin).toBe('Wiktionary, tramite DBnary')
    expect(text.changes).toContain('stessa licenza')
    expect(text.changes).not.toBe(WIKDICT_SOURCE.changes)
    expect(text.licence).toBe('Creative Commons Attribution-ShareAlike 4.0 International (CC BY-SA 4.0)')
    expect(sourceTextOf(WIKDICT_SOURCE, en).changes).toBe(WIKDICT_SOURCE.changes)
    const other = { ...WIKDICT_SOURCE, id: 'other', credit: 'C', origin: 'O', changes: 'X' }
    expect(sourceTextOf(other, it_)).toMatchObject({ credit: 'C', origin: 'O', changes: 'X' })
  })

  it('link the site, each origin and the licence', () => {
    expect(sourceLinksOf(WIKDICT_SOURCE, it_)).toEqual([
      { id: 'site', label: 'Sito · WikDict', url: 'https://www.wikdict.com' },
      { id: 'origin-0', label: 'Origine dei dati · Wiktionary', url: 'https://www.wiktionary.org' },
      { id: 'origin-1', label: 'Origine dei dati · DBnary', url: 'https://kaiko.getalp.org/about-dbnary/' },
      { id: 'licence', label: 'Licenza · CC BY-SA 4.0', url: 'https://creativecommons.org/licenses/by-sa/4.0/' },
    ])
  })
})

describe('keeping the false friends on the phone', () => {
  const entries: readonly FalseFriendEntry[] = [{ id: 'kalt', word: 'kalt', looksLike: 'caldo', means: 'freddo', said: 'warm', wordId: null }]
  const keeper = () => {
    const saved: string[] = []
    return { saved, keep: createFriendsKeeper((pair, list) => void saved.push(`${pair}:${list.length}`)) }
  }

  it('saves at once when the storage is ready', () => {
    const k = keeper()
    k.keep.storage(true)
    k.keep.offer('it-de', entries)
    expect(k.saved).toEqual(['it-de:1'])
  })

  it('saves an answer that came before the storage was ready as soon as it is, once', () => {
    const k = keeper()
    k.keep.offer('it-de', entries)
    expect(k.saved).toEqual([])
    k.keep.storage(true)
    k.keep.storage(true)
    expect(k.saved).toEqual(['it-de:1'])
  })

  it('does not save while the storage is not ready', () => {
    const k = keeper()
    k.keep.storage(true)
    k.keep.storage(false)
    k.keep.offer('it-de', entries)
    expect(k.saved).toEqual([])
  })
})
