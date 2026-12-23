import { describe, expect, it } from 'vitest'
import { readWikdict, type PackEntry } from '../wikdict.js'
import { bilingual, idOf, K, GERMAN_ENTRIES, GERMAN_FORMS, GERMAN_GENDERS, GERMAN_ITALIAN, mono } from './wikdict-fixture.js'

const read = () => readWikdict({ bilingual: bilingual(GERMAN_ITALIAN), mono: mono(GERMAN_ENTRIES, GERMAN_GENDERS, GERMAN_FORMS), head: 'de', target: 'it' })
const entryOf = (entries: readonly PackEntry[], key: string): PackEntry => {
  const found = entries.find((entry) => entry.key === key)
  if (found === undefined) throw new Error(`no entry ${key}; have ${entries.map((e) => e.key).join(', ')}`)
  return found
}

describe('reading WikDict into pack entries', () => {
  it('an entry has its headword, part of speech, gender and translations in the order of the senses', () => {
    const hund = entryOf(read().entries, K.hund)
    expect(hund).toMatchObject({ head: 'Hund', fold: 'hund', pos: 'noun', genders: ['masculine'], rank: 3.01 })
    expect(hund.senses).toEqual([
      { gloss: 'Haustier, dessen Vorfahre der Wolf ist', translations: ['cane', 'cagna'] },
      { gloss: 'Schimpfwort: gemeiner Mitmensch', translations: ['cane', 'canaglia'] },
    ])
  })

  it('senses with the same translations are one sense, under the first gloss', () => {
    const fahren = entryOf(read().entries, K.fahren)
    expect(fahren.senses.map((s) => s.translations)).toEqual([['andare', 'guidare'], ['guidare', 'condurre']])
    expect(fahren.rank).toBe(2.57)
  })

  it('a noun carries its plural and genitive; a plural that is the headword is not a form', () => {
    const { entries } = read()
    expect(entryOf(entries, K.hund).forms).toEqual({ plural: 'Hunde', genitive: 'Hundes' })
    expect(entryOf(entries, K.eltern).forms).toEqual({})
  })

  it('a verb the source tags by tense carries present, preterite and participle', () => {
    expect(entryOf(read().entries, K.machen).forms).toEqual({ present: 'macht', preterite: 'machte', participle: 'gemacht' })
  })

  it('a strong verb the source does not tag still gets them, by the stated fallback', () => {
    expect(entryOf(read().entries, K.fahren).forms).toEqual({ present: 'fährt', preterite: 'fuhr', participle: 'gefahren' })
  })

  it('the form index holds single inflected words, folded, and never a table label or a compound tense', () => {
    const { entries } = read()
    const fahren = entryOf(entries, K.fahren).formFolds
    expect(fahren).toEqual(expect.arrayContaining(['fuhr', 'fahrt', 'fahrst', 'gefahren', 'fahr', 'fuhre']))
    expect(fahren).not.toContain('perfekt')
    expect(fahren).not.toContain('gerundivum')
    expect(fahren).not.toContain('hatten gefahren')
    expect(fahren).not.toContain('fahren')
    expect(entryOf(entries, K.hund).formFolds).toEqual(['hunde', 'hunden', 'hundes'])
  })

  it('drops by rule, and counts each rule', () => {
    const { entries, report } = read()
    const keys = entries.map((entry) => entry.key)
    // A vulgar-only entry, an affix, a name translated only by itself (as an entry and as a sense).
    expect(keys.filter((key) => /scheiss|heit|allier/.test(key))).toEqual([])
    expect(keys).not.toContain(idOf('de', 'Hund', 'noun', 'deu/Hund__Substantiv__3'))
    expect(entries.filter((entry) => entry.head === 'Hund').map((entry) => entry.key).toSorted()).toEqual([K.hund, K.hundBare].toSorted())
    expect(keys).toContain(K.deutschland)
    expect(report.dropped).toEqual({ vulgar: 1, affix: 1, 'name-only': 2, headword: 0, duplicate: 1, foreign: 0, reviewed: 0 })
  })

  it('a word the source lists without an entry keeps only what its entries do not already say', () => {
    const { entries } = read()
    // "cane" is already in the entry of Hund; "segugio" is new.
    expect(entryOf(entries, K.hundBare).senses).toEqual([{ gloss: null, translations: ['segugio'] }])
    expect(entryOf(entries, K.kladderadatsch)).toMatchObject({ pos: 'other', genders: [] })
  })

  it('gives every entry a different key and the same output on every run', () => {
    const first = read().entries
    expect(new Set(first.map((entry) => entry.key)).size).toBe(first.length)
    expect(read().entries).toEqual(first)
    expect(first.map((entry) => entry.fold)).toEqual(first.map((entry) => entry.fold).toSorted())
  })

  it('works without the inflection file: no forms, the part of speech from the entry name', () => {
    const { entries } = readWikdict({ bilingual: bilingual(GERMAN_ITALIAN), mono: null, head: 'de', target: 'it' })
    expect(entryOf(entries, K.schoen)).toMatchObject({ pos: 'adjective', forms: {}, formFolds: [], genders: [] })
  })
})
