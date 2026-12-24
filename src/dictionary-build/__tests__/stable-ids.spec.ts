import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { isDictionaryId, wikdictKey } from '../../shared/dictionary/ids.js'
import { wordCardOf } from '../../shared/dictionary/review-words.js'
import { writePack } from '../pack.js'
import { entryMark, readWikdict, type PackEntry } from '../wikdict.js'
import { bilingual, type TranslationRow } from './wikdict-fixture.js'

const row = (lexentry: string, head: string, translation: string): TranslationRow => [lexentry, '01', null, head, translation, 100, 1]

/** A dump, and the same dump some months later: homographs were added that sort before, between and after the old entries. */
const OLD: readonly TranslationRow[] = [
  row('deu/der__Relativpronomen__1', 'der', 'che'),
  row('deu/sie__Personalpronomen__2', 'sie', 'lei'),
  row('deu/Masse__Substantiv__1', 'Masse', 'massa'),
  row('deu/Band__Substantiv__2', 'Band', 'nastro'),
  [null, null, null, 'Kladderadatsch', 'pasticcio', 16, 0.01],
]
const NEW: readonly TranslationRow[] = [
  ...OLD,
  row('deu/der__Demonstrativpronomen__1', 'der', 'quello'),
  row('deu/Sie__Personalpronomen__2', 'Sie', 'Lei'),
  row('deu/Maße__Substantiv__1', 'Maße', 'misure'),
  row('deu/Band__Substantiv__1', 'Band', 'volume'),
  row('deu/Band__Substantiv__102', 'Band', 'gruppo'),
  [null, null, null, 'kladderadatsch', 'chiasso', 16, 0.01],
]

const read = (rows: readonly TranslationRow[]): readonly PackEntry[] => readWikdict({ bilingual: bilingual(rows), mono: null, head: 'de', target: 'it' }).entries
const what = (entry: PackEntry): string => `${entry.head}|${entry.pos}|${entry.senses[0]?.translations[0] ?? ''}`
const idsOf = (entries: readonly PackEntry[]): Map<string, string> => new Map(entries.map((entry) => [what(entry), entry.key]))

describe('the id of a dictionary word', () => {
  it('is the same in a later dump that holds more homographs of it', () => {
    const before = idsOf(read(OLD))
    const after = idsOf(read(NEW))
    expect(before.size).toBe(5)
    expect(after.size).toBe(11)
    for (const [entry, id] of before) expect(`${entry} ${after.get(entry)}`).toBe(`${entry} ${id}`)
  })

  it('is different for every entry, however many homographs fold to the same lemma and part of speech', () => {
    const many = Array.from({ length: 14 }, (_, i) => row(`deu/der__Pronomen${i}__1`, 'der', `t${i}`))
    const entries = read([...NEW, ...many])
    expect(new Set(entries.map((entry) => entry.key)).size).toBe(entries.length)
    expect(entries).toHaveLength(25)
    // The pack takes them: no two rows under one key.
    const stamp = writePack(join(mkdtempSync(join(tmpdir(), 'stable-ids-')), 'de-it.sqlite'), entries, { head: 'de', target: 'it', sourceDate: '2026-11-25' })
    expect(stamp.entries).toBe(25)
  })

  it('two entries whose marks meet: the later one is left out and counted, nothing throws and no other key moves', () => {
    const plain = readWikdict({ bilingual: bilingual(NEW), mono: null, head: 'de', target: 'it' })
    const met = readWikdict({ bilingual: bilingual(NEW), mono: null, head: 'de', target: 'it', markOf: (name) => (name.startsWith('deu/Band__') ? 'same000' : entryMark(name)) })
    expect(plain.report.keyCollisions).toBe(0)
    expect(met.report.keyCollisions).toBe(2)
    expect(met.entries.filter((entry) => entry.head === 'Band').map((entry) => entry.key)).toEqual(['wd.de.band.same000'])
    const others = (entries: readonly PackEntry[]): string[] => entries.filter((entry) => entry.head !== 'Band').map((entry) => entry.key)
    expect(others(met.entries)).toEqual(others(plain.entries))
  })

  it('does not fold the entry number of the source: entry 102 and entry 2 are two words', () => {
    const ids = idsOf(read(NEW))
    expect(ids.get('Band|noun|gruppo')).toBe(wikdictKey('de', 'Band', entryMark('deu/Band__Substantiv__102')))
    expect(ids.get('Band|noun|nastro')).toBe(wikdictKey('de', 'Band', entryMark('deu/Band__Substantiv__2')))
    expect(entryMark('deu/Band__Substantiv__2')).toMatch(/^[a-z0-9]{7}$/)
    expect(entryMark('deu/Band__Substantiv__2')).toBe(entryMark('deu/Band__Substantiv__2'.normalize('NFD')))
  })

  it('does not carry the part of speech we read for the entry: naming a class otherwise later renames no id', () => {
    const entries = read(OLD)
    for (const entry of entries) expect(entry.key.split('.')).toHaveLength(4)
    // A pronoun and a noun: neither id says which.
    expect(entries.find((entry) => entry.head === 'der')?.key).toBe(`wd.de.der.${entryMark('deu/der__Relativpronomen__1')}`)
    expect(entries.find((entry) => entry.head === 'Masse')?.key).toBe(`wd.de.masse.${entryMark('deu/Masse__Substantiv__1')}`)
  })

  it('is a dictionary id, and fits a card id with its facet', () => {
    const long = 'Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft'.slice(0, 60)
    for (const entry of read([...NEW, row(`deu/${long}__Substantiv__1`, long, 'x')])) {
      expect(isDictionaryId(entry.key)).toBe(true)
      expect(wordCardOf(entry.key).length).toBeLessThanOrEqual(100)
    }
  })
})
