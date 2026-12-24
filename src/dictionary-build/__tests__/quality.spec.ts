import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { readWikdict, type PackEntry, type WikdictInput } from '../wikdict.js'
import { ReviewedFileSchema, reviewedFor } from '../reviewed.js'
import { bilingual, GERMAN_ENTRIES, GERMAN_FORMS, GERMAN_GENDERS, GERMAN_ITALIAN, GERMAN_ODD, GERMAN_ORDER, ITALIAN_KNOWN, K, mono, ODD_ENTRIES, ODD_GENDERS, ORDER_ENTRIES, ORDER_FORMS, REVIEWED_FIXTURE } from './wikdict-fixture.js'

const german = (more: Partial<WikdictInput> = {}) =>
  readWikdict({
    bilingual: bilingual([...GERMAN_ITALIAN, ...GERMAN_ODD]),
    mono: mono([...GERMAN_ENTRIES, ...ODD_ENTRIES], [...GERMAN_GENDERS, ...ODD_GENDERS], GERMAN_FORMS),
    targetMono: mono(ITALIAN_KNOWN, [], []),
    reviewed: reviewedFor(REVIEWED_FIXTURE, 'de', 'it'),
    head: 'de',
    target: 'it',
    ...more,
  })
const byHead = (entries: readonly PackEntry[], head: string): PackEntry[] => entries.filter((entry) => entry.head === head)
const one = (entries: readonly PackEntry[], key: string): PackEntry => {
  const found = entries.find((entry) => entry.key === key)
  if (found === undefined) throw new Error(`no entry ${key}`)
  return found
}

describe('what the source marks as no longer in use', () => {
  it('a sense marked so is flagged and goes after the senses in use', () => {
    const { entries, report } = german()
    expect(one(entries, K.giftOld).senses).toEqual([{ gloss: 'veraltet: Geschenk', translations: ['regalo'], archaic: true }])
    expect(one(entries, K.gift).senses).toEqual([{ gloss: 'gesundheitsschädliche Substanz', translations: ['veleno', 'tossico'] }])
    expect(byHead(entries, 'Gabe')[0]?.senses.map((sense) => [sense.translations[0], sense.archaic ?? false])).toEqual([['dono', false], ['elemosina', true]])
    expect(report.archaicSenses).toBe(2)
  })

  it('a word going out of use is not one out of use', () => {
    const { entries } = readWikdict({ bilingual: bilingual([['deu/Poet__Substantiv__1', '01', 'bildungssprachlich, veraltend sonst scherzhaft: ein Künstler', 'Poet', 'poeta', 114, 1.11]]), mono: null, head: 'de', target: 'it' })
    expect(entries[0]?.senses[0]?.archaic).toBeUndefined()
  })
})

describe('an article and the pronoun written like it', () => {
  it('the article is an article; neither carries a gender, which is a noun\'s', () => {
    const { entries } = german()
    expect(one(entries, K.derArticle)).toMatchObject({ pos: 'article', genders: [] })
    expect(one(entries, K.derPronoun)).toMatchObject({ pos: 'pronoun', genders: [] })
    expect(one(entries, K.gift).genders).toEqual(['neuter'])
  })
})

describe('a translation in a third language', () => {
  it('goes when the dictionary of the language does not know it and the same sense has one it knows', () => {
    const { entries, report } = german()
    expect(one(entries, K.hatschek).senses[0]?.translations).toEqual(['pipa'])
    expect(report.dropped.foreign).toBe(2)
  })

  it('stays when the sense has no translation the dictionary knows: a rare word is not thrown away', () => {
    expect(byHead(german().entries, 'Kleinod')[0]?.senses[0]?.translations).toEqual(['cimelio'])
  })

  it('nothing is judged without the file of the language', () => {
    expect(one(german({ targetMono: null }).entries, K.hatschek).senses[0]?.translations).toEqual(['pipa', 'anticircunflejo', 'wedge'])
  })
})

describe('the reviewed list', () => {
  it('a listed translation is left out, and what the line gives instead is written in its place as it is', () => {
    const { entries, report } = german()
    // What a person wrote in its place is not judged by the rule about words of a third language (`sirenio` is not in the fixture's Italian).
    expect(one(entries, K.seekuh).senses[0]?.translations).toEqual(['sirenio', 'lamantino'])
    expect(report.dropped.reviewed).toBe(2)
  })

  it('a headword whose only translation is listed keeps the reviewed one written beside the line', () => {
    const { entries, report } = german()
    expect(byHead(entries, 'Regalboden').map((entry) => entry.senses.map((sense) => sense.translations))).toEqual([[['ripiano']]])
    expect(report.emptied).toEqual([])
    const rows = [[null, null, null, 'andare', 'begeben', 16, 1.02], [null, null, null, 'bello', 'Beau', 16, 1.0]] as const
    const italian = readWikdict({ bilingual: bilingual(rows), mono: null, head: 'it', target: 'de', reviewed: reviewedFor(REVIEWED_FIXTURE, 'it', 'de') })
    expect(italian.entries.map((entry) => [entry.head, entry.senses[0]?.translations])).toEqual([['andare', ['gehen']]])
    // A line with nothing to put in its place leaves the word out, and the build is told: it refuses.
    expect(italian.report.emptied).toEqual(['bello'])
    const bare = { schemaVersion: 1 as const, deny: [{ lang: 'de' as const, word: 'Regalboden', target: 'it' as const, translation: 'tablet', why: 'no replacement written' }] }
    const emptied = german({ reviewed: reviewedFor(bare, 'de', 'it') })
    expect(byHead(emptied.entries, 'Regalboden')).toEqual([])
    expect(emptied.report.emptied).toEqual(['Regalboden'])
  })

  it('a listed word is the word as written: the city keeps its capital and its place', () => {
    const rows = [[null, null, null, 'troia', 'Sau', 12, 0.3], [null, null, null, 'Troia', 'Troja', 12, 0.3], [null, null, null, 'cavallo di Troia', 'Trojanisches Pferd', 12, 0.2], [null, null, null, 'figlio di troia', 'Hurensohn', 12, 0.1]] as const
    const kept = readWikdict({ bilingual: bilingual(rows), mono: null, head: 'it', target: 'de', reviewed: reviewedFor(REVIEWED_FIXTURE, 'it', 'de') })
    expect(kept.entries.map((entry) => entry.head).toSorted()).toEqual(['Troia', 'cavallo di Troia'])
  })

  it('without the list the same build keeps them', () => {
    const { entries } = german({ reviewed: undefined })
    expect(one(entries, K.seekuh).senses[0]?.translations).toEqual(['sirena', 'lamantino'])
    expect(byHead(entries, 'Regalboden')[0]?.senses[0]?.translations).toEqual(['tablet'])
  })

  it('a listed headword is left out of every pack of its language, also when the source has no gloss for it', () => {
    const rows = [[null, null, null, 'cazzo', 'Penis', 12, 0.48], [null, null, null, 'cazzo di', 'verdammt', 12, 0.1], [null, null, null, 'cazzotto', 'Faustschlag', 12, 0.1], [null, null, null, 'andare', 'gehen', 16, 1.02]] as const
    const kept = readWikdict({ bilingual: bilingual(rows), mono: null, head: 'it', target: 'de', reviewed: reviewedFor(REVIEWED_FIXTURE, 'it', 'de') })
    // As a headword and as a whole word of a longer one; `cazzotto` (a punch) is another word.
    expect(kept.entries.map((entry) => entry.head)).toEqual(['andare', 'cazzotto'])
    expect(kept.report.dropped.reviewed).toBe(2)
    expect(readWikdict({ bilingual: bilingual(rows), mono: null, head: 'it', target: 'de' }).entries.map((entry) => entry.head)).toEqual(['andare', 'cazzo', 'cazzo di', 'cazzotto'])
  })

  it('a line of another pack does not apply', () => {
    expect(reviewedFor(REVIEWED_FIXTURE, 'de', 'en').translation('Seekuh', 'sirena')).toBeNull()
    expect(reviewedFor(REVIEWED_FIXTURE, 'en', 'it').word('cazzo')).toBe(false)
  })

  it('the list in the repository reads, every line with its reason, and a translation never without its pack', () => {
    const file = ReviewedFileSchema.parse(JSON.parse(readFileSync(new URL('../data/reviewed.json', import.meta.url), 'utf8')))
    expect(file.deny.length).toBeGreaterThan(0)
    expect(new Set(file.deny.map((line) => `${line.lang} ${line.word} ${line.target ?? ''} ${line.translation ?? ''}`)).size).toBe(file.deny.length)
    expect(ReviewedFileSchema.safeParse({ schemaVersion: 1, deny: [{ lang: 'de', word: 'x', translation: 'y', why: 'z' }] }).success).toBe(false)
    expect(ReviewedFileSchema.safeParse({ schemaVersion: 1, deny: [{ lang: 'de', word: 'x', instead: ['y'], why: 'z' }] }).success).toBe(false)
  })
})

describe('a word the source lists without an entry', () => {
  it('takes its part of speech from the file of its language when the entries agree, and its id does not move', () => {
    const rows = [[null, null, null, 'andare', 'gehen', 16, 1.02], [null, null, null, 'bello', 'schön', 12, 0.44]] as const
    const { entries, report } = readWikdict({ bilingual: bilingual(rows), mono: mono(ITALIAN_KNOWN, [], []), head: 'it', target: 'de' })
    expect(one(entries, K.andare).pos).toBe('verb')
    // `bello` is an adjective and a noun: nothing is guessed.
    expect(byHead(entries, 'bello')[0]?.pos).toBe('other')
    expect(report.posRecovered).toBe(1)
    expect(readWikdict({ bilingual: bilingual(rows), mono: null, head: 'it', target: 'de' }).entries.map((entry) => entry.key)).toEqual(entries.map((entry) => entry.key))
  })
})

describe('how the forms under a key are written', () => {
  it('is kept when they are not all written like the key', () => {
    const fahren = one(german().entries, K.fahren)
    expect(fahren.formSpelled['fahrt']).toBe('fahrt fährt')
    expect(fahren.formSpelled['fuhre']).toBe('führe')
    expect(fahren.formSpelled['fuhr']).toBeUndefined()
    expect(one(german().entries, K.hund).formSpelled).toEqual({ hunde: 'Hunde', hunden: 'Hunden', hundes: 'Hundes' })
  })
})

describe('what a search needs written in the pack', () => {
  const { entries } = readWikdict({ bilingual: bilingual(GERMAN_ORDER), mono: mono(ORDER_ENTRIES, [], ORDER_FORMS), head: 'de', target: 'it' })

  it('a plural that folds like its noun is a form of it, with how it is written', () => {
    const apfel = one(entries, K.apfel)
    expect(apfel.formFolds).toEqual(['apfel'])
    expect(apfel.formSpelled).toEqual({ apfel: 'Äpfel' })
    expect(apfel.forms).toEqual({ plural: 'Äpfel' })
  })

  it('the headword itself, with or without its capital or its ß, is never a form of it', () => {
    const rows = [['deu/Straße__Substantiv__1', '01', 'Verkehrsweg', 'Straße', 'strada', 200, 1.0]] as const
    const forms = [['deu/Straße__Substantiv__1', 'die Straße', 'die Straße'], ['deu/Straße__Substantiv__1', 'die Strasse', 'die Strasse'], ['deu/Straße__Substantiv__1', 'die Straßen', 'die Straßen']] as const
    const built = readWikdict({ bilingual: bilingual(rows), mono: mono([['deu/Straße__Substantiv__1', 'Straße', 'noun']], [], forms), head: 'de', target: 'it' })
    expect(built.entries[0]?.formFolds).toEqual(['strassen'])
  })

  it('a headword with an umlaut carries its spelled-out form, in a language that spells umlauts out and nowhere else', () => {
    expect(one(entries, K.maedchen).spelled).toBe('maedchen')
    expect(one(entries, K.haus).spelled).toBeNull()
    expect(one(entries, K.strasse).spelled).toBeNull()
    const italian = readWikdict({ bilingual: bilingual([['ita/würstel__sost__1', null, 'salsiccia', 'würstel', 'Würstchen', 100, 1]]), mono: null, head: 'it', target: 'de' })
    expect(italian.entries[0]?.spelled).toBeNull()
  })
})
