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
  gift: idOf('de', 'Gift', 'noun', 'deu/Gift__Substantiv__1'),
  giftOld: idOf('de', 'Gift', 'noun', 'deu/Gift__Substantiv__2'),
  derArticle: idOf('de', 'der', 'article', 'deu/der__Artikel__1'),
  derPronoun: idOf('de', 'der', 'pronoun', 'deu/der__Demonstrativpronomen__1'),
  hatschek: idOf('de', 'Hatschek', 'noun', 'deu/Hatschek__Substantiv__1'),
  poet: idOf('de', 'Poet', 'noun', 'deu/Poet__Substantiv__1'),
  pott: idOf('de', 'Pott', 'noun', 'deu/Pott__Substantiv__1'),
  pot: idOf('de', 'Pot', 'noun', 'deu/Pot__Substantiv__1'),
  seekuh: idOf('de', 'Seekuh', 'noun', 'deu/Seekuh__Substantiv__1'),
  andare: idOf('it', 'andare', 'other', 'it//andare'),
  reise: idOf('de', 'Reise', 'noun', 'deu/Reise__Substantiv__1'),
  reis: idOf('de', 'Reis', 'noun', 'deu/Reis__Substantiv__1'),
  reisen: idOf('de', 'reisen', 'verb', 'deu/reisen__Verb__1'),
  haus: idOf('de', 'Haus', 'noun', 'deu/Haus__Substantiv__1'),
  hausen: idOf('de', 'hausen', 'verb', 'deu/hausen__Verb__1'),
  apfel: idOf('de', 'Apfel', 'noun', 'deu/Apfel__Substantiv__1'),
  aepfeln: idOf('de', 'äpfeln', 'verb', 'deu/äpfeln__Verb__1'),
  strasse: idOf('de', 'Straße', 'noun', 'deu/Straße__Substantiv__1'),
  strass: idOf('de', 'Strass', 'noun', 'deu/Strass__Substantiv__1'),
  maedchen: idOf('de', 'Mädchen', 'noun', 'deu/Mädchen__Substantiv__1'),
  maedchenname: idOf('de', 'Mädchenname', 'noun', 'deu/Mädchenname__Substantiv__1'),
  maestro: idOf('de', 'Maestro', 'noun', 'deu/Maestro__Substantiv__1'),
  fuhre: idOf('de', 'Fuhre', 'noun', 'deu/Fuhre__Substantiv__1'),
  fallen: idOf('de', 'fallen', 'verb', 'deu/fallen__Verb__1'),
  faellen: idOf('de', 'fällen', 'verb', 'deu/fällen__Verb__1'),
  fall: idOf('de', 'Fall', 'noun', 'deu/Fall__Substantiv__1'),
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

/**
 * Rows for the rules about what the source gets wrong or leaves unclear: a sense no longer in use, an
 * article with a pronoun beside it, a translation in a third language, a wrong translation that is on the
 * reviewed list, and words that only look like the query once an umlaut is guessed.
 */
export const GERMAN_ODD: readonly TranslationRow[] = [
  ['deu/Gift__Substantiv__1', '01', 'gesundheitsschädliche Substanz', 'Gift', 'veleno | tossico', 120, 1.19],
  ['deu/Gift__Substantiv__2', '01', 'veraltet: Geschenk', 'Gift', 'regalo', 100, 0.83],
  ['deu/Gabe__Substantiv__1', '01', 'veraltet: Almosen', 'Gabe', 'elemosina', 60, 0.5],
  ['deu/Gabe__Substantiv__1', '02', 'etwas Geschenktes', 'Gabe', 'dono', 100, 0.5],
  ['deu/der__Artikel__1', '01', 'definiter Artikel', 'der', "il | lo | l'", 100, 0.42],
  ['deu/der__Demonstrativpronomen__1', '01', 'Nominativ Singular maskulin des Demonstrativpronomens', 'der', 'quello | questo', 100, 0.78],
  ['deu/Hatschek__Substantiv__1', '01', 'diakritisches Zeichen', 'Hatschek', 'pipa | anticircunflejo | wedge', 90, 0.2],
  ['deu/Kleinod__Substantiv__1', '01', 'Kostbarkeit', 'Kleinod', 'cimelio', 90, 0.2],
  ['deu/Seekuh__Substantiv__1', '01', 'Zoologie: Meeressäuger', 'Seekuh', 'sirena | lamantino', 90, 0.8],
  ['deu/Regalboden__Substantiv__1', '01', 'Brett in einem Regal', 'Regalboden', 'tablet', 1, 0.17],
  ['deu/Poet__Substantiv__1', '01', 'Dichter', 'Poet', 'poeta', 114, 1.11],
  ['deu/Pott__Substantiv__1', '01', 'Topf', 'Pott', 'pentola', 80, 2.0],
  ['deu/Pot__Substantiv__1', '01', 'Einsatz beim Poker', 'Pot', 'piatto', 80, 1.5],
  // The most important of the three is the one `reise` is least likely to mean.
  ['deu/Reis__Substantiv__1', '01', 'Getreide', 'Reis', 'riso', 150, 3.0],
  ['deu/Reise__Substantiv__1', '01', 'Fahrt', 'Reise', 'viaggio', 150, 2.0],
  ['deu/reisen__Verb__1', '01', 'eine Reise machen', 'reisen', 'viaggiare', 150, 1.0],
]

export const ODD_FORMS: readonly FormRow[] = [
  ['deu/Reis__Substantiv__1', 'dem Reise', 'dem Reise', { number: 'Singular', case: 'DativeCase' }],
  ['deu/reisen__Verb__1', 'ich reise', 'reise'],
]

export const ODD_ENTRIES: readonly EntryRow[] = [
  ['deu/Gift__Substantiv__1', 'Gift', 'noun'],
  ['deu/Gift__Substantiv__2', 'Gift', 'noun'],
  ['deu/Gabe__Substantiv__1', 'Gabe', 'noun'],
  ['deu/der__Artikel__1', 'der', 'article'],
  ['deu/der__Demonstrativpronomen__1', 'der', 'demonstrativePronoun'],
  ['deu/Hatschek__Substantiv__1', 'Hatschek', 'noun'],
  ['deu/Kleinod__Substantiv__1', 'Kleinod', 'noun'],
  ['deu/Seekuh__Substantiv__1', 'Seekuh', 'noun'],
  ['deu/Regalboden__Substantiv__1', 'Regalboden', 'noun'],
  ['deu/Poet__Substantiv__1', 'Poet', 'noun'],
  ['deu/Pott__Substantiv__1', 'Pott', 'noun'],
  ['deu/Pot__Substantiv__1', 'Pot', 'noun'],
  ['deu/Reis__Substantiv__1', 'Reis', 'noun'],
  ['deu/Reise__Substantiv__1', 'Reise', 'noun'],
  ['deu/reisen__Verb__1', 'reisen', 'verb'],
]

export const ODD_GENDERS: readonly (readonly [string, string])[] = [
  ['deu/Gift__Substantiv__1', 'neuter'],
  ['deu/Gift__Substantiv__2', 'feminine'],
  ['deu/der__Demonstrativpronomen__1', 'masculine'],
  ['deu/der__Demonstrativpronomen__1', 'feminine'],
]

/** The Italian the dictionary of Italian knows, for the rule about a translation in a third language (`cimelio` is not in it). */
export const ITALIAN_KNOWN: readonly EntryRow[] = [
  ['ita/pipa__sost__1', 'pipa', 'noun'],
  ['ita/sirena__sost__1', 'sirena', 'noun'],
  ['ita/lamantino__sost__1', 'lamantino', 'noun'],
  ['ita/veleno__sost__1', 'veleno', 'noun'],
  ['ita/tossico__sost__1', 'tossico', 'noun'],
  ['ita/andare__verb__1', 'andare', 'verb'],
  ['ita/guidare__verb__1', 'guidare', 'verb'],
  ['ita/condurre__verb__1', 'condurre', 'verb'],
  ['ita/bello__agg__1', 'bello', 'adjective'],
  ['ita/bello__sost__1', 'bello', 'noun'],
]

export const REVIEWED_FIXTURE = {
  schemaVersion: 1 as const,
  deny: [
    { lang: 'de' as const, word: 'Seekuh', target: 'it' as const, translation: 'sirena', why: 'a siren is not a sea cow' },
    { lang: 'de' as const, word: 'Regalboden', target: 'it' as const, translation: 'tablet', instead: ['ripiano'], why: 'a shelf board is not a tablet' },
    { lang: 'it' as const, word: 'cazzo', why: 'vulgar; the source gives no gloss' },
    { lang: 'it' as const, word: 'troia', why: 'vulgar; the source gives no gloss' },
    { lang: 'it' as const, word: 'andare', target: 'de' as const, translation: 'begeben', instead: ['gehen'], why: 'the only translation given, and wrong' },
    { lang: 'it' as const, word: 'bello', target: 'de' as const, translation: 'Beau', why: 'the only translation given, and wrong' },
  ],
}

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

/**
 * Rows for the order of a search: in each pair the word a learner means is the LESS important one in the
 * source, so only the rule can put it first. `haus` is also a form of `hausen`, `Äpfel` folds like `Apfel`
 * and is a form of `äpfeln` but for its capital, `Strasse` is a form of `Strass`; `Maestro` starts with
 * `mae` as written, `Mädchen` only once its umlaut is spelled out.
 */
export const GERMAN_ORDER: readonly TranslationRow[] = [
  ['deu/Haus__Substantiv__1', '01', 'Gebäude', 'Haus', 'casa', 200, 1.0],
  ['deu/hausen__Verb__1', '01', 'unter schlechten Bedingungen wohnen', 'hausen', 'albergare', 100, 2.0],
  ['deu/Apfel__Substantiv__1', '01', 'Frucht', 'Apfel', 'mela', 200, 1.0],
  ['deu/äpfeln__Verb__1', '01', 'Kot absetzen (Pferd)', 'äpfeln', 'sterco', 50, 2.0],
  ['deu/Straße__Substantiv__1', '01', 'Verkehrsweg', 'Straße', 'strada', 200, 1.0],
  ['deu/Strass__Substantiv__1', '01', 'Glasschmuck', 'Strass', 'strass', 50, 2.0],
  ['deu/Mädchen__Substantiv__1', '01', 'Kind weiblichen Geschlechts', 'Mädchen', 'ragazza', 200, 2.0],
  ['deu/Mädchenname__Substantiv__1', '01', 'Vorname', 'Mädchenname', 'nome da ragazza', 50, 1.0],
  ['deu/Maestro__Substantiv__1', '01', 'Meister', 'Maestro', 'maestro', 50, 0.5],
  // More important than `fahren`, and `führe` is a form of `fahren`.
  ['deu/Fuhre__Substantiv__1', '01', 'Wagenladung', 'Fuhre', 'carico', 50, 3.0],
  // `Fällen` is the dative plural of the most important of the three.
  ['deu/fallen__Verb__1', '01', 'sich abwärts bewegen', 'fallen', 'cadere', 100, 2.0],
  ['deu/fällen__Verb__1', '01', 'einen Baum umhauen', 'fällen', 'abbattere', 100, 0.5],
  ['deu/Fall__Substantiv__1', '01', 'Sturz', 'Fall', 'caduta', 100, 3.0],
]

export const ORDER_ENTRIES: readonly EntryRow[] = [
  ['deu/Haus__Substantiv__1', 'Haus', 'noun'],
  ['deu/hausen__Verb__1', 'hausen', 'verb'],
  ['deu/Apfel__Substantiv__1', 'Apfel', 'noun'],
  ['deu/äpfeln__Verb__1', 'äpfeln', 'verb'],
  ['deu/Straße__Substantiv__1', 'Straße', 'noun'],
  ['deu/Strass__Substantiv__1', 'Strass', 'noun'],
  ['deu/Mädchen__Substantiv__1', 'Mädchen', 'noun'],
  ['deu/Mädchenname__Substantiv__1', 'Mädchenname', 'noun'],
  ['deu/Maestro__Substantiv__1', 'Maestro', 'noun'],
  ['deu/Fuhre__Substantiv__1', 'Fuhre', 'noun'],
  ['deu/fallen__Verb__1', 'fallen', 'verb'],
  ['deu/fällen__Verb__1', 'fällen', 'verb'],
  ['deu/Fall__Substantiv__1', 'Fall', 'noun'],
]

export const ORDER_FORMS: readonly FormRow[] = [
  ['deu/hausen__Verb__1', 'haus!', 'haus', { mood: 'ImperativeMood' }],
  ['deu/Apfel__Substantiv__1', 'die Äpfel', 'Äpfel', { rank: 2, number: 'Plural', case: 'Nominative' }],
  ['deu/äpfeln__Verb__1', 'äpfel!', 'äpfel', { mood: 'ImperativeMood' }],
  ['deu/Strass__Substantiv__1', 'dem Strasse', 'dem Strasse', { number: 'Singular', case: 'DativeCase' }],
  ['deu/Fall__Substantiv__1', 'den Fällen', 'den Fällen', { number: 'Plural', case: 'DativeCase' }],
]
