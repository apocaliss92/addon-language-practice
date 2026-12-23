/**
 * WikDict (https://www.wikdict.com, Wiktionary data via DBnary, CC BY-SA 4.0) read into the entries of one
 * dictionary pack. Two files are read: the bilingual one (`de-it.sqlite3`: a headword, its senses, their
 * translations, a score and an importance) and, when there is one, the file of the headword's language
 * (`de.sqlite3`: part of speech, gender, inflected forms). Only German has inflected forms in the source.
 *
 * What is left out, each by a rule that is counted in the report:
 * - `headword`: a headword over 60 characters or with no letter in it;
 * - `affix`: a prefix, a suffix, a symbol, or a headword that starts or ends with a hyphen;
 * - `name-only`: a sense of a proper noun, or one glossed as a surname or a first name, whose only
 *   translation is the headword itself (it says nothing); an entry left with no sense goes with it;
 * - `vulgar`: an entry whose every sense is marked vulgar in its gloss. An entry with one ordinary sense
 *   stays whole;
 * - `duplicate`: a translation the source lists without an entry when an entry of the same headword
 *   already gives it;
 * - `foreign`: a one-word translation the dictionary of its own language does not know, when the same sense
 *   has one it does know (`Hatschek` is given a Spanish and an English word beside the Italian one). A sense
 *   with no known translation is left as it is: a rare word is not thrown away on that evidence;
 * - `reviewed`: a headword or a translation on the reviewed list (`reviewed.ts`).
 *
 * What is kept and marked:
 * - a sense the source marks as no longer in use (`veraltet: Geschenk` for `Gift`) is `archaic` and goes
 *   after the others;
 * - a gender is kept for a noun only: the source gives `der` the pronoun two of them;
 * - a word the source lists without an entry takes its part of speech from the file of its language when
 *   every entry of that spelling agrees on one. Its id does not carry it (it stays `x`): another dump may
 *   add a second part of speech, and an id never depends on the other entries.
 */
import { createHash } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import type { Gender } from '../shared/content/item.js'
import { GENDERS } from '../shared/content/item.js'
import type { Language } from '../shared/content/common.js'
import { foldWord, nearWord, spelledOut, spellsUmlauts } from '../shared/dictionary/fold.js'
import { KEY_MARK_LENGTH, MAX_KEY_SLUG, wikdictKey, type DictPos } from '../shared/dictionary/ids.js'
import { lemmaSlug } from '../shared/content/id-format.js'
import { NOTHING_REVIEWED, type Reviewed } from './reviewed.js'

export interface PackSense {
  /** What the sense is, in the headword's language, when the source says. */
  readonly gloss: string | null
  readonly translations: readonly string[]
  /** The source marks the sense as no longer in use. */
  readonly archaic?: true
}

export interface PrincipalForms {
  readonly plural?: string
  readonly genitive?: string
  /** Third person singular, present. */
  readonly present?: string
  /** Third person singular, preterite. */
  readonly preterite?: string
  readonly participle?: string
}

export interface PackEntry {
  readonly key: string
  readonly head: string
  readonly fold: string
  readonly pos: DictPos
  readonly genders: readonly Gender[]
  readonly forms: PrincipalForms
  readonly senses: readonly PackSense[]
  /** The source's importance of the word: what ranks two results of the same kind. */
  readonly rank: number
  /** The headword with its umlauts spelled out (`maedchen`), in a language that spells them out and when that is not its fold; else null. */
  readonly spelled: string | null
  /** Every inflected form as a search key (folded); the headword's own key only for a form written otherwise (`Äpfel` for `Apfel`). */
  readonly formFolds: readonly string[]
  /**
   * For a form key whose forms are not all written like the key: how they are written, capitals included,
   * separated by a space (`fahrt` for `fahren`: `fahrt fährt`; `hunde` for `Hund`: `Hunde`). It is what lets
   * a search tell the form as typed from one that only looks like it.
   */
  readonly formSpelled: Readonly<Record<string, string>>
}

export const DROP_RULES = ['vulgar', 'affix', 'name-only', 'headword', 'duplicate', 'foreign', 'reviewed'] as const
export type DropRule = (typeof DROP_RULES)[number]

export interface BuildReport {
  readonly rows: number
  readonly entries: number
  readonly senses: number
  readonly forms: number
  readonly withGender: number
  readonly withForms: number
  readonly dropped: Readonly<Record<DropRule, number>>
  /** Entries left out because their key is another entry's: two source names with the same hash, which is not expected to happen. */
  readonly keyCollisions: number
  /** Senses marked as no longer in use. */
  readonly archaicSenses: number
  /** Words without an entry in the source that took a part of speech from the file of their language. */
  readonly posRecovered: number
  /** Headwords a reviewed line left with no translation and nothing in its place: the line needs `instead`, and the build stops. */
  readonly emptied: readonly string[]
}

export interface WikdictInput {
  readonly bilingual: DatabaseSync
  /** The file of the headword's language, or null: no gender, no forms. */
  readonly mono: DatabaseSync | null
  /** The file of the translations' language, or null: no translation is judged foreign. */
  readonly targetMono?: DatabaseSync | null
  /** The reviewed list for this pack. */
  readonly reviewed?: Reviewed
  readonly head: Language
  readonly target: Language
  /** The mark of an entry from its name in the source; `entryMark` unless a spec needs two entries to meet. */
  readonly markOf?: (sourceName: string) => string
}

/**
 * The mark that ends an id: a hash of the entry's own name in the source (`deu/Hund__Substantiv__1`, or
 * `de//<headword>` for a word the source lists without an entry). It is a function of that name alone, so
 * an entry keeps its id whatever else a later dump adds.
 */
export function entryMark(sourceName: string): string {
  const digest = createHash('sha256').update(sourceName.normalize('NFC'), 'utf8').digest()
  return (digest.readBigUInt64BE(0) % 36n ** BigInt(KEY_MARK_LENGTH)).toString(36).padStart(KEY_MARK_LENGTH, '0')
}

export const MAX_HEADWORD = MAX_KEY_SLUG
const MAX_GLOSS = 160

const str = (value: unknown): string | null => (typeof value === 'string' && value !== '' ? value : null)
const num = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value : 0)

/** The source's part-of-speech names (its own, and the ones in an entry's name in German, Italian and English). */
const POS_NAMES: readonly (readonly [RegExp, DictPos | 'affix'])[] = [
  [/^(propernoun|proper_noun|nompr|eigenname|nome$|nome_proprio)/, 'proper-noun'],
  [/^(noun|substantiv|sost)/, 'noun'],
  [/^(verb|hilfsverb)/, 'verb'],
  [/^(adjective|adjektiv|agg)/, 'adjective'],
  [/^(adverb|avv)/, 'adverb'],
  [/^(article|artikel|articolo|definitearticle|art$)/, 'article'],
  [/pron/, 'pronoun'],
  [/^(numeral|number|cardinal|ordinal|numerale|zahl)/, 'numeral'],
  [/^(preposition|adposition|prep|präposition)/, 'preposition'],
  [/^(conjunction|konjunktion|cong|subjunktion)/, 'conjunction'],
  [/^(interjection|interjektion|inter)/, 'interjection'],
  [/^(phraseologicalunit|proverb|expression|idiom|redewendung|sprichwort|phrase|wortverbindung|loc|espr)/, 'phrase'],
  [/^(suffix|prefix|affix|infix|symbol|präfix|suffisso|prefisso|letter|buchstabe)/, 'affix'],
]

function posOf(name: string | null): DictPos | 'affix' {
  if (name === null) return 'other'
  const lower = name.toLowerCase()
  return POS_NAMES.find(([pattern]) => pattern.test(lower))?.[1] ?? 'other'
}

/** The part-of-speech name in `deu/Hund__Substantiv__1`. */
function posNameOf(lexentry: string): string | null {
  const parts = lexentry.split('__')
  return parts.length >= 3 ? (parts.at(-2) ?? null) : null
}

const VULGAR: Readonly<Partial<Record<Language, RegExp>>> = {
  de: /(^|[^\p{L}])(vulgär|derb)([^\p{L}]|$)/iu,
  it: /(^|[^\p{L}])(volgare|volg\.)([^\p{L}]|$)/iu,
  en: /(^|[^\p{L}])vulgar([^\p{L}]|$)/iu,
}
/** How a gloss says the sense is no longer in use. `veraltend` (going out of use) is not it. */
const ARCHAIC: Readonly<Partial<Record<Language, RegExp>>> = {
  de: /(^|[^\p{L}])veraltet([^\p{L}]|$)/iu,
  it: /(^|[^\p{L}])(arcaico|arcaismo|obsoleto|desueto|antiquato)([^\p{L}]|$)/iu,
  en: /(^|[^\p{L}])(archaic|obsolete)([^\p{L}]|$)/iu,
}
const GENDERED: ReadonlySet<DictPos> = new Set(['noun', 'proper-noun'])
const ONE_WORD = /^\p{L}+$/u
const NAME_GLOSS = /nachname|familienname|vorname|cognome|nome proprio|surname|given name|family name/i
const ARTICLES: Readonly<Partial<Record<Language, ReadonlySet<string>>>> = { de: new Set(['der', 'die', 'das', 'den', 'dem', 'des']) }
const LETTER = /\p{L}/u
const startsUpper = (word: string): boolean => {
  const first = word.charAt(0)
  return first !== first.toLowerCase()
}

interface FormRow {
  readonly full: string
  readonly word: string
  readonly rank: number | null
  readonly number: string | null
  readonly mood: string | null
  readonly tense: string | null
  readonly kase: string | null
}

/**
 * The rows of an inflection table that are one inflected word. An article before a noun is taken off; a
 * compound tense (`hätten gefahren`) is not a word; a row that starts with a capital under a headword that
 * does not is a label of the table (`Perfekt`, `Gerundivum`), never a form.
 */
function singleForms(rows: readonly Record<string, unknown>[], head: string, language: Language): FormRow[] {
  const articles = ARTICLES[language]
  const out: FormRow[] = []
  for (const row of rows) {
    const written = str(row['written'])
    const full = str(row['full'])
    if (written === null || full === null) continue
    const tokens = written.replace(/[!?.,]+$/, '').trim().split(/\s+/)
    const kept = tokens.length === 2 && articles?.has((tokens[0] ?? '').toLowerCase()) === true ? tokens.slice(1) : tokens
    const word = kept[0]
    if (kept.length !== 1 || word === undefined || !LETTER.test(word)) continue
    if (startsUpper(word) && !startsUpper(head)) continue
    const rank = row['rank']
    out.push({ full, word, rank: typeof rank === 'number' ? rank : null, number: str(row['number']), mood: str(row['mood']), tense: str(row['tense']), kase: str(row['kase']) })
  }
  return out
}

const only = (candidates: readonly string[]): string | undefined => {
  const distinct = [...new Set(candidates)]
  return distinct.length === 1 ? distinct[0] : undefined
}
const THIRD = /^er\/sie\/es /
const FIRST = /^ich /

/**
 * The forms a learner is shown. A noun: the nominative plural (the row the source ranks second) and the
 * genitive singular. A verb, from the rows the source tags with tense and mood; for a verb it does not tag
 * (most strong verbs), by these rules, each only when exactly one form fits: the participle is the one
 * participle row that does not end in `-end`; the preterite is the form that is both first and third
 * person and does not end in `-e` (`fuhr`); the present is the third person form in `-t` that is not the
 * preterite (`fährt`). When more than one fits, the form is left out, never guessed.
 */
function principalForms(forms: readonly FormRow[], head: string, pos: DictPos): PrincipalForms {
  if (pos === 'noun' || pos === 'proper-noun') {
    const plural = forms.find((form) => form.rank === 2 && form.word !== head)?.word
    const genitive = forms.filter((form) => form.number === 'Singular' && form.kase === 'GenitiveCase' && form.word !== head).map((form) => form.word).toSorted()[0]
    return { ...(plural === undefined ? {} : { plural }), ...(genitive === undefined ? {} : { genitive }) }
  }
  if (pos !== 'verb') return {}
  const third = forms.filter((form) => THIRD.test(form.full))
  const tagged = (tense: string): string | undefined => only(third.filter((form) => form.tense === tense && form.mood === 'IndicativeMood').map((form) => form.word))
  const participles = forms.filter((form) => form.mood === 'Participle')
  const participle = only(participles.filter((form) => form.tense === 'Perfect').map((form) => form.word)) ?? only(participles.filter((form) => form.tense === null && !form.word.endsWith('end')).map((form) => form.word))
  const first = new Set(forms.filter((form) => FIRST.test(form.full)).map((form) => form.word))
  const preterite = tagged('Past') ?? only(third.filter((form) => form.tense === null && first.has(form.word) && !form.word.endsWith('e')).map((form) => form.word))
  const present = tagged('Present') ?? only(third.filter((form) => form.tense === null && form.word.endsWith('t') && form.word !== preterite).map((form) => form.word))
  return { ...(present === undefined ? {} : { present }), ...(preterite === undefined ? {} : { preterite }), ...(participle === undefined ? {} : { participle }) }
}

interface Row {
  readonly lexentry: string | null
  readonly sense: string | null
  readonly head: string
  readonly translations: readonly string[]
  readonly importance: number
}

function readRows(db: DatabaseSync): Row[] {
  const rows: Row[] = []
  for (const row of db.prepare('SELECT lexentry, sense, written_rep, trans_list, importance FROM translation ORDER BY lexentry, sense_num, score DESC, trans_list').iterate()) {
    const head = str(row['written_rep'])?.trim()
    const list = str(row['trans_list'])
    if (head === undefined || head === '' || list === null) continue
    const translations = [...new Set(list.split(' | ').map((t) => t.trim()).filter((t) => t !== ''))]
    if (translations.length === 0) continue
    const gloss = str(row['sense'])?.split('\n')[0]?.trim() ?? null
    rows.push({ lexentry: str(row['lexentry']), sense: gloss === null || gloss === '' ? null : gloss.slice(0, MAX_GLOSS), head, translations, importance: num(row['importance']) })
  }
  return rows
}

function groupBy<T>(items: readonly T[], keyOf: (item: T) => string): Map<string, T[]> {
  const out = new Map<string, T[]>()
  for (const item of items) {
    const key = keyOf(item)
    const bucket = out.get(key)
    if (bucket === undefined) out.set(key, [item])
    else bucket.push(item)
  }
  return out
}

/** Senses in the source's order, the ones no longer in use last; a sense whose translations an earlier one already has, in the same order, is not repeated. */
function sensesOf(rows: readonly Row[], archaic: RegExp | undefined): PackSense[] {
  const seen = new Set<string>()
  const senses: PackSense[] = []
  for (const row of rows) {
    const signature = row.translations.join('\u0000')
    if (seen.has(signature)) continue
    seen.add(signature)
    senses.push({ gloss: row.sense, translations: row.translations, ...(row.sense !== null && archaic?.test(row.sense) === true ? { archaic: true as const } : {}) })
  }
  return [...senses.filter((sense) => sense.archaic !== true), ...senses.filter((sense) => sense.archaic === true)]
}

interface FormKeys {
  readonly folds: readonly string[]
  readonly spelled: Readonly<Record<string, string>>
}

/** The search keys of the forms of an entry, and how the forms under a key are written when not all like the key. */
function formKeys(forms: readonly FormRow[], head: string): FormKeys {
  const headNear = nearWord(head)
  const written = new Map<string, Set<string>>()
  for (const form of forms) {
    const fold = foldWord(form.word)
    // The headword itself, but for a capital, is not a form of it; a plural that differs by an umlaut alone is.
    if (nearWord(form.word) === headNear) continue
    written.set(fold, (written.get(fold) ?? new Set<string>()).add(form.word.normalize('NFC')))
  }
  const folds = [...written.keys()].toSorted()
  const spelled = Object.fromEntries(folds.flatMap((fold) => {
    const all = [...(written.get(fold) ?? [])].toSorted()
    return all.some((word) => word !== fold) ? [[fold, all.join(' ')] as const] : []
  }))
  return { folds, spelled }
}

const isGender = (value: unknown): value is Gender => GENDERS.some((gender) => gender === value)
const round = (value: number): number => Math.round(value * 100) / 100

export function readWikdict(input: WikdictInput): { readonly entries: readonly PackEntry[]; readonly report: BuildReport } {
  const { head: language } = input
  const rows = readRows(input.bilingual)
  const dropped: Record<DropRule, number> = { vulgar: 0, affix: 0, 'name-only': 0, headword: 0, duplicate: 0, foreign: 0, reviewed: 0 }
  const reviewed = input.reviewed ?? NOTHING_REVIEWED
  /** The headwords a reviewed line took a translation from and put nothing in its place. */
  const bare = new Set<string>()
  const emptied = new Set<string>()
  const archaic = ARCHAIC[language]
  const targetHas = input.targetMono?.prepare('SELECT 1 FROM entry WHERE written_rep = ? LIMIT 1') ?? null
  const knownCache = new Map<string, boolean>()
  /** Whether the dictionary of the translations' language has the word, as written or in lower case. */
  const targetKnows = (word: string): boolean => {
    const cached = knownCache.get(word)
    if (cached !== undefined) return cached
    const known = targetHas !== null && (targetHas.get(word) !== undefined || (word !== word.toLowerCase() && targetHas.get(word.toLowerCase()) !== undefined))
    knownCache.set(word, known)
    return known
  }
  /** The translations of one sense without the reviewed errors and without the words judged foreign. */
  const cleaned = (head: string, translations: readonly string[]): readonly string[] => {
    /** What a reviewed line wrote in place of a translation: a person chose it, no rule judges it. */
    const byHand = new Set<string>()
    const allowed = [
      ...new Set(
        translations.flatMap((translation) => {
          const instead = reviewed.translation(head, translation)
          if (instead === null) return [translation]
          dropped.reviewed += 1
          if (instead.length === 0) bare.add(head)
          for (const written of instead) byHand.add(written)
          return instead
        }),
      ),
    ]
    if (targetHas === null) return allowed
    const single = allowed.filter((translation) => ONE_WORD.test(translation))
    if (!single.some(targetKnows)) return allowed
    return allowed.filter((translation) => {
      const foreign = ONE_WORD.test(translation) && !byHand.has(translation) && !targetKnows(translation)
      if (foreign) dropped.foreign += 1
      return !foreign
    })
  }
  const headPos = input.mono?.prepare('SELECT DISTINCT part_of_speech AS pos FROM entry WHERE written_rep = ?') ?? null
  let posRecovered = 0
  const monoEntry = input.mono?.prepare('SELECT part_of_speech AS pos FROM entry WHERE lexentry = ?') ?? null
  const monoForms = input.mono?.prepare('SELECT other_written_full AS "full", other_written AS written, rank, number, mood, tense, "case" AS kase FROM form WHERE lexentry = ? ORDER BY rowid') ?? null
  const vulgar = VULGAR[language]
  const markOf = input.markOf ?? entryMark
  const taken = new Set<string>()
  let keyCollisions = 0
  /** The key of an entry, or null when another entry already has it (counted, never moved: a moved key would depend on the other entries). */
  const keyFor = (head: string, sourceName: string): string | null => {
    const key = wikdictKey(language, head, markOf(sourceName))
    if (taken.has(key)) {
      keyCollisions += 1
      return null
    }
    taken.add(key)
    return key
  }
  const spelledFor = (head: string): string | null => {
    const spelled = spelledOut(head)
    return spellsUmlauts(language) && spelled !== foldWord(head) ? spelled : null
  }
  const headwordOk = (head: string): boolean => head.length <= MAX_HEADWORD && LETTER.test(head) && lemmaSlug(head) !== ''
  const entries: PackEntry[] = []
  /** What the entries of a headword already translate it with. */
  const said = new Map<string, Set<string>>()

  const withEntry = rows.filter((row): row is Row & { readonly lexentry: string } => row.lexentry !== null)
  // The source has no index on the gender table: one pass over it, keeping the entries this pack has.
  const wanted = new Set(withEntry.map((row) => row.lexentry))
  const gendersOf = new Map<string, Gender[]>()
  for (const row of input.mono?.prepare('SELECT lexentry, gender FROM gender').iterate() ?? []) {
    const lexentry = row['lexentry']
    const gender = row['gender']
    if (typeof lexentry === 'string' && wanted.has(lexentry) && isGender(gender)) gendersOf.set(lexentry, [...(gendersOf.get(lexentry) ?? []), gender])
  }
  for (const [lexentry, group] of [...groupBy(withEntry, (row) => row.lexentry)].toSorted(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    const head = group[0]?.head
    if (head === undefined) continue
    const known = said.get(head) ?? new Set<string>()
    for (const row of group) for (const translation of row.translations) known.add(translation)
    said.set(head, known)
    const pos = posOf(str(monoEntry?.get(lexentry)?.['pos']) ?? posNameOf(lexentry))
    if (pos === 'affix' || head.startsWith('-') || head.endsWith('-')) {
      dropped.affix += 1
      continue
    }
    if (!headwordOk(head)) {
      dropped.headword += 1
      continue
    }
    if (reviewed.word(head)) {
      dropped.reviewed += 1
      continue
    }
    const kept = group.map((row) => ({ ...row, translations: cleaned(head, row.translations) })).filter((row) => {
      if (row.translations.length === 0) return false
      const nameOnly = (pos === 'proper-noun' || (row.sense !== null && NAME_GLOSS.test(row.sense))) && row.translations.every((t) => t === head)
      if (nameOnly) dropped['name-only'] += 1
      return !nameOnly
    })
    if (kept.length === 0) {
      if (bare.has(head)) emptied.add(head)
      continue
    }
    if (vulgar !== undefined && kept.every((row) => row.sense !== null && vulgar.test(row.sense))) {
      dropped.vulgar += 1
      continue
    }
    const key = keyFor(head, lexentry)
    if (key === null) continue
    const forms = monoForms === null ? [] : singleForms(monoForms.all(lexentry), head, language)
    const fold = foldWord(head)
    const genders = GENDERED.has(pos) ? (gendersOf.get(lexentry) ?? []) : []
    const keys = formKeys(forms, head)
    entries.push({
      key,
      head,
      fold,
      pos,
      genders: GENDERS.filter((gender) => genders.includes(gender)),
      forms: principalForms(forms, head, pos),
      senses: sensesOf(kept, archaic),
      rank: round(Math.max(...kept.map((row) => row.importance))),
      spelled: spelledFor(head),
      formFolds: keys.folds,
      formSpelled: keys.spelled,
    })
  }

  const withoutEntry = rows.filter((row) => row.lexentry === null)
  for (const [head, group] of [...groupBy(withoutEntry, (row) => row.head)].toSorted(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    if (head.startsWith('-') || head.endsWith('-')) {
      dropped.affix += 1
      continue
    }
    if (!headwordOk(head)) {
      dropped.headword += 1
      continue
    }
    if (reviewed.word(head)) {
      dropped.reviewed += 1
      continue
    }
    const known = said.get(head)
    const clean = cleaned(head, [...new Set(group.flatMap((row) => row.translations))])
    if (clean.length === 0 && bare.has(head) && known === undefined) emptied.add(head)
    const fresh = clean.filter((translation) => {
      const repeat = known?.has(translation) === true
      if (repeat) dropped.duplicate += 1
      return !repeat
    })
    if (fresh.length === 0) continue
    const key = keyFor(head, `${language}//${head}`)
    if (key === null) continue
    const named = [...new Set((headPos?.all(head) ?? []).map((row) => posOf(str(row['pos']))).filter((pos): pos is Exclude<DictPos, 'other'> => pos !== 'affix' && pos !== 'other'))]
    const pos = named.length === 1 ? (named[0] ?? 'other') : 'other'
    if (pos !== 'other') posRecovered += 1
    entries.push({ key, head, fold: foldWord(head), pos, genders: [], forms: {}, senses: [{ gloss: null, translations: fresh }], rank: round(Math.max(...group.map((row) => row.importance))), spelled: spelledFor(head), formFolds: [], formSpelled: {} })
  }

  const sorted = entries.toSorted((a, b) => (a.fold !== b.fold ? (a.fold < b.fold ? -1 : 1) : a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
  return {
    entries: sorted,
    report: {
      rows: rows.length,
      entries: sorted.length,
      senses: sorted.reduce((sum, entry) => sum + entry.senses.length, 0),
      forms: sorted.reduce((sum, entry) => sum + entry.formFolds.length, 0),
      withGender: sorted.filter((entry) => entry.genders.length > 0).length,
      withForms: sorted.filter((entry) => Object.keys(entry.forms).length > 0).length,
      dropped,
      keyCollisions,
      archaicSenses: sorted.reduce((sum, entry) => sum + entry.senses.filter((sense) => sense.archaic === true).length, 0),
      posRecovered,
      emptied: [...emptied].toSorted(),
    },
  }
}
