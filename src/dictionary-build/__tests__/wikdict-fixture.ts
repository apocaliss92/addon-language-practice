/** A tiny WikDict: the tables and columns of the real files, a handful of rows chosen for the rules under test. */
import { DatabaseSync } from 'node:sqlite'
import { wikdictKey, type DictPos } from '../../shared/dictionary/ids.js'
import { entryMark } from '../wikdict.js'

/** The id the builder gives the entry the source names `sourceName` (`deu/Hund__Substantiv__1`; `de//Hund` for a word without an entry). */
export const idOf = (language: string, head: string, pos: DictPos, sourceName: string): string => wikdictKey(language, head, pos, entryMark(sourceName))

/** The ids of the fixture entries the specs name. */
export const K = {
  hund: idOf('de', 'Hund', 'noun', 'deu/Hund__Substantiv__1'),
  hundBare: idOf('de', 'Hund', 'other', 'de//Hund'),
  fahren: idOf('de', 'fahren', 'verb', 'deu/fahren__Verb__1'),
  fahrt: idOf('de', 'Fahrt', 'noun', 'deu/Fahrt__Substantiv__1'),
  machen: idOf('de', 'machen', 'verb', 'deu/machen__Verb__1'),
  eltern: idOf('de', 'Eltern', 'noun', 'deu/Eltern__Substantiv__1'),
  deutschland: idOf('de', 'Deutschland', 'proper-noun', 'deu/Deutschland__Substantiv__1'),
  kladderadatsch: idOf('de', 'Kladderadatsch', 'other', 'de//Kladderadatsch'),
  schoen: idOf('de', 'schön', 'adjective', 'deu/schön__Adjektiv__1'),
  schon: idOf('de', 'schon', 'adverb', 'deu/schon__Adverb__1'),
  citta: idOf('it', 'città', 'noun', 'ita/città__sost__1'),
  cane: idOf('it', 'cane', 'noun', 'ita/cane__sost__1'),
} as const

export type TranslationRow = readonly [lexentry: string | null, senseNum: string | null, sense: string | null, writtenRep: string, transList: string, score: number, importance: number]
export type EntryRow = readonly [lexentry: string, writtenRep: string, pos: string]
export type FormRow = readonly [lexentry: string, full: string, written: string, extra?: { readonly rank?: number; readonly number?: string; readonly mood?: string; readonly tense?: string; readonly case?: string }]

export function bilingual(rows: readonly TranslationRow[]): DatabaseSync {
  const db = new DatabaseSync(':memory:')
  db.exec('CREATE TABLE translation(lexentry, sense_num, sense, written_rep TEXT, trans_list, score, is_good, importance)')
  const insert = db.prepare('INSERT INTO translation VALUES (?, ?, ?, ?, ?, ?, 1, ?)')
  for (const row of rows) insert.run(...row)
  return db
}

export function mono(entries: readonly EntryRow[], genders: readonly (readonly [string, string])[], forms: readonly FormRow[]): DatabaseSync {
  const db = new DatabaseSync(':memory:')
  db.exec('CREATE TABLE entry(lexentry TEXT, vocable TEXT, written_rep TEXT, part_of_speech, gender, pronun_list)')
  db.exec('CREATE TABLE gender(lexentry TEXT, gender TEXT)')
  db.exec('CREATE TABLE form(lexentry TEXT, other_written_full, pos TEXT, rank, number TEXT, mood TEXT, person TEXT, tense TEXT, voice TEXT, "case" TEXT, definiteness TEXT, inflection TEXT, other_written)')
  const entry = db.prepare('INSERT INTO entry VALUES (?, NULL, ?, ?, NULL, NULL)')
  for (const row of entries) entry.run(...row)
  const gender = db.prepare('INSERT INTO gender VALUES (?, ?)')
  for (const row of genders) gender.run(...row)
  const form = db.prepare('INSERT INTO form(lexentry, other_written_full, other_written, rank, number, mood, tense, "case") VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
  for (const [lexentry, full, written, extra] of forms) form.run(lexentry, full, written, extra?.rank ?? null, extra?.number ?? null, extra?.mood ?? null, extra?.tense ?? null, extra?.case ?? null)
  return db
}

export const GERMAN_ITALIAN: readonly TranslationRow[] = [
  ['deu/Hund__Substantiv__1', '01', 'Haustier, dessen Vorfahre der Wolf ist', 'Hund', 'cane | cagna', 237.1, 3.01],
  ['deu/Hund__Substantiv__1', '02', 'Schimpfwort: gemeiner Mitmensch', 'Hund', 'cane | canaglia', 133.6, 3.01],
  ['deu/Hund__Substantiv__3', '01', 'deutscher Nachname, Familienname', 'Hund', 'Hund', 100, 0.002],
  ['deu/fahren__Verb__1', '01', 'sich mit einem Fahrzeug fortbewegen', 'fahren', 'andare | guidare', 130.6, 1.61],
  ['deu/fahren__Verb__1', '02', 'sich zu Wasser fortbewegen', 'fahren', 'andare | guidare', 130, 1.61],
  ['deu/fahren__Verb__1', '04', 'ein Fahrzeug lenken', 'fahren', 'guidare | condurre', 150, 2.57],
  ['deu/Fahrt__Substantiv__1', '01', 'Reise', 'Fahrt', 'viaggio | corsa', 120, 1.2],
  ['deu/machen__Verb__1', '01', 'etwas tun', 'machen', 'fare', 200, 4.1],
  ['deu/schon__Adverb__1', '01', 'früher als erwartet', 'schon', 'già', 167.5, 0.93],
  ['deu/schön__Adjektiv__1', '01', 'ästhetisch', 'schön', 'bello', 169.2, 1.66],
  ['deu/Scheiß__Substantiv__1', '01', 'vulgär: Unsinn', 'Scheiß', 'cazzata', 50, 0.4],
  ['deu/Allier__Substantiv__1', '01', 'Fluss in Frankreich', 'Allier', 'Allier', 110, 0.0003],
  ['deu/Deutschland__Substantiv__1', '01', 'Staat in Mitteleuropa', 'Deutschland', 'Germania', 300, 5],
  ['deu/-heit__Suffix__1', '01', 'Suffix', '-heit', '-ità', 10, 0.1],
  ['deu/Eltern__Substantiv__1', '01', 'Vater und Mutter', 'Eltern', 'genitori', 210, 2.2],
  [null, null, null, 'Hund', 'cane', 16, 3.0],
  [null, null, null, 'Hund', 'segugio', 16, 3.0],
  [null, null, null, 'Kladderadatsch', 'pasticcio', 16, 0.01],
]

export const GERMAN_ENTRIES: readonly EntryRow[] = [
  ['deu/Hund__Substantiv__1', 'Hund', 'noun'],
  ['deu/Hund__Substantiv__3', 'Hund', 'noun'],
  ['deu/fahren__Verb__1', 'fahren', 'verb'],
  ['deu/Fahrt__Substantiv__1', 'Fahrt', 'noun'],
  ['deu/machen__Verb__1', 'machen', 'verb'],
  ['deu/schon__Adverb__1', 'schon', 'adverb'],
  ['deu/schön__Adjektiv__1', 'schön', 'adjective'],
  ['deu/Scheiß__Substantiv__1', 'Scheiß', 'noun'],
  ['deu/Allier__Substantiv__1', 'Allier', 'properNoun'],
  ['deu/Deutschland__Substantiv__1', 'Deutschland', 'properNoun'],
  ['deu/-heit__Suffix__1', '-heit', 'suffix'],
  ['deu/Eltern__Substantiv__1', 'Eltern', 'noun'],
]

export const GERMAN_GENDERS: readonly (readonly [string, string])[] = [
  ['deu/Hund__Substantiv__1', 'masculine'],
  ['deu/Fahrt__Substantiv__1', 'feminine'],
  ['deu/Deutschland__Substantiv__1', 'neuter'],
]

/** `fahren` the way the source has strong verbs (no tense on any row); `machen` the way it has tagged ones. */
export const GERMAN_FORMS: readonly FormRow[] = [
  ['deu/Hund__Substantiv__1', 'der Hund', 'Hund', { rank: 1, number: 'Singular', case: 'Nominative' }],
  ['deu/Hund__Substantiv__1', 'die Hunde', 'Hunde', { rank: 2, number: 'Plural', case: 'Nominative' }],
  ['deu/Hund__Substantiv__1', 'des Hundes', 'des Hundes', { number: 'Singular', case: 'GenitiveCase' }],
  ['deu/Hund__Substantiv__1', 'den Hunden', 'den Hunden', { number: 'Plural', case: 'DativeCase' }],
  ['deu/Eltern__Substantiv__1', 'die Eltern', 'die Eltern', { rank: 2 }],
  ['deu/fahren__Verb__1', 'ich fahre', 'fahre'],
  ['deu/fahren__Verb__1', 'du fährst', 'fährst'],
  ['deu/fahren__Verb__1', 'er/sie/es fährt', 'fährt'],
  ['deu/fahren__Verb__1', 'ihr fahrt', 'fahrt'],
  ['deu/fahren__Verb__1', 'ich fuhr', 'fuhr'],
  ['deu/fahren__Verb__1', 'er/sie/es fuhr', 'fuhr'],
  ['deu/fahren__Verb__1', 'ich führe', 'führe'],
  ['deu/fahren__Verb__1', 'er/sie/es führe', 'führe'],
  ['deu/fahren__Verb__1', 'er/sie/es fahre', 'fahre'],
  ['deu/fahren__Verb__1', 'gefahren', 'gefahren', { mood: 'Participle' }],
  ['deu/fahren__Verb__1', 'fahrend', 'fahrend', { mood: 'Participle' }],
  ['deu/fahren__Verb__1', 'Gerundivum', 'Gerundivum', { mood: 'Participle' }],
  ['deu/fahren__Verb__1', 'Perfekt', 'Perfekt'],
  ['deu/fahren__Verb__1', 'fahr!', 'fahr', { mood: 'ImperativeMood' }],
  ['deu/fahren__Verb__1', 'sie hätten gefahren', 'hätten gefahren'],
  ['deu/machen__Verb__1', 'er/sie/es macht', 'macht', { mood: 'IndicativeMood', tense: 'Present' }],
  ['deu/machen__Verb__1', 'er/sie/es machte', 'machte', { mood: 'IndicativeMood', tense: 'Past' }],
  ['deu/machen__Verb__1', 'er/sie/es machte', 'machte', { mood: 'SubjunctiveMood', tense: 'Past' }],
  ['deu/machen__Verb__1', 'er/sie/es mache', 'mache', { mood: 'QuotativeMood', tense: 'Present' }],
  ['deu/machen__Verb__1', 'gemacht', 'gemacht', { mood: 'Participle', tense: 'Perfect' }],
  ['deu/schön__Adjektiv__1', 'schöner', 'schöner'],
  ['deu/schön__Adjektiv__1', 'schönsten', 'schönsten'],
]
