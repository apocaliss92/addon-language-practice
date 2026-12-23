/**
 * What the Dictionary's screens say, decided apart from how they draw it: which state "Tutto" and the idioms
 * filter are in, why a word was found, how a meaning, a source and a source's tag read in the language of
 * the screen, and what a row or a button does. The components only draw what these return, so the rules
 * the operator set (no "not found" for an unanswered question, the warning after the answer only, the
 * removal on the full page only) are tested here, without a renderer.
 */
import { LEVELS, type Language, type Level } from '../../../shared/content-schema.js'
import { isDictionaryId } from '../../../shared/dictionary/ids.js'
import type { FalseFriendEntry, PackState, SearchHit, Sense } from '../../../shared/dictionary/schema.js'
import { DICTIONARY_SOURCES, type DictionarySource } from '../../../shared/dictionary/sources.js'
import type { Translate } from '../../i18n/index.js'
import type { DeckState } from '../review/idiom-list.js'
import { emptyReasonOf, type EmptyReason, type SearchState } from './search.js'
import { falseFriendOf, type ReviewState } from './word-state.js'

/** The idioms as a dictionary list needs them: whether the decks answered, which levels did not, and how many idioms answer what is typed. */
export interface IdiomSide {
  readonly state: DeckState
  readonly failed: readonly Level[]
  readonly found: number
}

/** What is not known of the idioms: still read, not readable at all, or not readable for some levels. */
export type IdiomNote = { readonly kind: 'loading' } | { readonly kind: 'failed' } | { readonly kind: 'partial'; readonly levels: readonly Level[] }

const inOrder = (levels: readonly Level[]): readonly Level[] => LEVELS.filter((level) => levels.includes(level))

function idiomNoteOf(side: IdiomSide): IdiomNote | null {
  if (side.state === 'loading') return { kind: 'loading' }
  if (side.state === 'failed') return { kind: 'failed' }
  return side.state === 'partial' ? { kind: 'partial', levels: inOrder(side.failed) } : null
}

export interface AllInput {
  /** What is typed, normalised; null when nothing is. */
  readonly query: string | null
  /** The language typed in. */
  readonly typing: Language
  readonly online: boolean
  readonly search: SearchState
  /** How many words of the phone answer the query: what is shown when the hub cannot be asked. */
  readonly phoneHits: number
  readonly idioms: IdiomSide
}

/** Who answered: the hub, or the phone alone because there is no connection, the hub did not answer, or the hub refused the query. */
export type AnsweredFrom = 'hub' | 'offline' | 'unreachable' | 'refused'

export type AllView =
  | { readonly kind: 'prompt' }
  | { readonly kind: 'searching' }
  | {
      readonly kind: 'results'
      readonly from: AnsweredFrom
      /** Asking the hub again can help: only when it did not answer. */
      readonly retry: boolean
      /** A dictionary that is not installed or unreadable, to name above what was found. Null when the empty state says it. */
      readonly pack: 'absent' | 'damaged' | null
      readonly words: boolean
      /** Why nothing is shown; `words-only` when the idioms were not all searched, so "no such word" would claim too much. */
      readonly empty: EmptyReason | 'phone' | 'words-only' | null
      readonly idioms: IdiomNote | null
      /** Data of the installed dictionary is on screen: its credit is due. */
      readonly credited: boolean
    }

/**
 * The state of "Tutto". Nothing found is said only for what answered: while the idiom decks are still read
 * the screen keeps searching, and when they could not be read it says the words have nothing and the idioms
 * were not searched.
 */
export function allViewOf(input: AllInput): AllView {
  const { query, search, idioms } = input
  if (query === null) return { kind: 'prompt' }
  const phone = !input.online || search.kind === 'failed'
  if (!phone && (search.kind !== 'answered' || search.request.q !== query || search.request.lang !== input.typing)) return { kind: 'searching' }
  const hits = search.kind === 'answered' ? search.hits : []
  const words = phone ? input.phoneHits > 0 : hits.length > 0
  const nothing = !words && idioms.found === 0
  if (nothing && idioms.state === 'loading') return { kind: 'searching' }
  const note = idiomNoteOf(idioms)
  const from: AnsweredFrom = !input.online ? 'offline' : search.kind === 'failed' ? search.why : 'hub'
  const packState: PackState = search.kind === 'answered' && !phone ? search.pack : 'ready'
  const reason = search.kind === 'answered' ? emptyReasonOf(search.pack, search.inflected) : 'no-word'
  const empty = !nothing ? null : note !== null ? 'words-only' : phone ? 'phone' : reason
  const packSaid = empty === 'pack-absent' || empty === 'pack-damaged'
  return { kind: 'results', from, retry: from === 'unreachable', pack: packState === 'ready' || packSaid ? null : packState, words, empty, idioms: note, credited: !phone && hits.some((hit) => hit.source === 'wikdict') }
}

export type IdiomsView =
  | { readonly kind: 'loading' }
  | { readonly kind: 'failed' }
  | { readonly kind: 'empty' }
  /** `levels`: the level chips (none when there is one level); `partial`: the levels that could not be read; `none`: nothing answers the search and the level. */
  | { readonly kind: 'list'; readonly levels: readonly Level[]; readonly partial: readonly Level[] | null; readonly none: boolean }

/** The state of the idioms filter: what the Idioms section it replaces told apart, level chips and unreadable levels included. */
export function idiomsViewOf(side: IdiomSide, levels: readonly Level[]): IdiomsView {
  if (side.state === 'loading' || side.state === 'failed' || side.state === 'empty') return { kind: side.state }
  return { kind: 'list', levels, partial: side.state === 'partial' ? inOrder(side.failed) : null, none: side.found === 0 }
}

export type FriendTarget = { readonly kind: 'word'; readonly id: string } | { readonly kind: 'search'; readonly text: string }

/** What a row of the false friends opens: the page of its word, or, when no dictionary on the hub has one, the search for it. */
export function friendTargetOf(entry: FalseFriendEntry): FriendTarget {
  return entry.wordId === null ? { kind: 'search', text: entry.word } : { kind: 'word', id: entry.wordId }
}

/** The false friend a review card warns of: none before the answer is shown, where it would give the answer away. */
export function friendOnCard<F extends { readonly word: string }>(entries: readonly F[], term: string, answered: boolean): F | null {
  if (!answered) return null
  const found = falseFriendOf(entries, term)
  return found
}

/**
 * What to look up in place of a page that is gone: a row kept on the phone (a false friend) holds the id its
 * word had, and a dictionary rebuilt since gives the word another id, so the hub answers that it has no such
 * page. Then the kept word is searched. Null when the hub was not asked or did not answer: that is said on
 * the page, with its way to ask again.
 */
export function searchInsteadOf(why: 'offline' | 'failed' | PackState, kept: string | null): string | null {
  return why === 'offline' || why === 'failed' ? null : kept
}

export interface MissingView {
  readonly icon: string
  /** The key of the sentence that says why. */
  readonly body: string
  readonly retry: boolean
}

/** A word neither the hub nor the phone can show, on its page and in its sheet alike: why, and whether asking again can help. */
export function missingViewOf(why: 'offline' | 'failed' | PackState): MissingView {
  return { icon: why === 'offline' || why === 'failed' ? 'wifi-off' : 'book-a', body: `word.missing.${why}`, retry: why === 'failed' }
}

/** Whether "remove from review" is offered: on the full page only (`canRemove`), and only for a dictionary word. */
export function removeOffered(state: ReviewState, canRemove: boolean): boolean {
  return canRemove && state.kind === 'in' && state.removable
}

export interface RemoveConfirm {
  readonly title: string
  readonly message: string
  readonly confirmLabel: string
  readonly cancelLabel: string
  readonly destructive: true
}

/** The question asked before a word leaves the review, both buttons in the language of the screen. */
export function removeConfirmOf(t: Translate, head: string): RemoveConfirm {
  return { title: t('word.removeTitle', { word: head }), message: t('word.removeBody'), confirmLabel: t('word.remove'), cancelLabel: t('word.removeCancel'), destructive: true }
}

/**
 * The labels the source writes inside a translation, by the key of their text: every one the four packs of
 * 2026-11-25 hold that says something in the language of the screen. Read from the packs, not guessed: a
 * parenthesis there is otherwise a part of the translation itself (`(mit Gewalt) nehmen`, `venir(e) fuori`).
 */
const TAGS: Readonly<Record<string, string>> = {
  dated: 'dated',
  vulgar: 'vulgar',
  'volg.': 'vulgar',
  'coll.': 'colloquial',
  'adj.': 'adj',
  'pl.': 'pl',
  'cook.': 'cook',
  UK: 'uk',
  US: 'us',
  ceramics: 'ceramics',
  pharma: 'pharma',
  membrane: 'membrane',
  'soluble colorant': 'solubleColorant',
  'at a hotel': 'atHotel',
}

/** What the same packs carry in parentheses that is no part of the translation and says nothing to a learner: leftovers of the source's own markup. */
const NOISE: readonly string[] = ['it', '!', 'etc.', 'exemple n.2', 'or connessi according to the gender']

/** A reference to a numbered sense of the source (`(7)`, `(2,3)`), or a note in a script neither language of the app is written in. */
const isNoise = (part: string): boolean => NOISE.includes(part) || /^\d+$/.test(part) || /[\u0370-\u03ff\u0400-\u052f]/.test(part)

/**
 * A translation with the source's label tags (`(dated)`) said in the language of the screen. A label is
 * never shown as the source wrote it: one that has a text is translated, one that is noise is taken out
 * (with the dash the source hangs on it), and a parenthesis that holds anything else is the translation's
 * own and stays as written.
 */
export function localiseTags(text: string, t: Translate): string {
  const read = text.replace(/\(([^()]+)\)(\s*-\s+)?/g, (whole: string, inner: string, dash: string | undefined) => {
    const parts = inner.split(',').map((part) => part.trim())
    if (!parts.every((part) => TAGS[part] !== undefined || isNoise(part))) return whole
    const said = parts.flatMap((part) => {
      const key = TAGS[part]
      return key === undefined ? [] : [t(`tag.${key}`)]
    })
    return said.length === 0 ? '' : `(${said.join(', ')})${dash ?? ''}`
  })
  return read === text ? text : read.replace(/\s+,/g, ',').replace(/\s{2,}/g, ' ').trim()
}

/** The meaning a review card shows. A dictionary word's is the source's text, kept with the progress as the source wrote it: its labels are said in the language of the screen. A lesson's meaning is ours and stays as written. */
export function cardMeaningOf(item: { readonly id: string; readonly meaning: string }, t: Translate): string {
  return isDictionaryId(item.id) ? localiseTags(item.meaning, t) : item.meaning
}

export interface SenseLine {
  /** What stands above the translations: the source's definition (marked when it is in another language than the screen), or the language of the translations; with "no longer in use" where it applies. */
  readonly label: string
  readonly translations: string
}

export interface SenseContext {
  /** The language the source's definitions are in: the headword's. */
  readonly glossLang: Language
  /** The language of the screen. */
  readonly uiLang: string
  /** What names a sense the source does not define: the language of its translations. */
  readonly fallback: string
}

/**
 * The meanings as the page shows them. A sense without a translation is left out, so a definition is never
 * the only thing shown; a definition in another language than the screen's is the source's own text and is
 * marked as such ("Definition in German: …"), so it does not read as a part of the app left untranslated.
 */
export function senseLinesOf(senses: readonly Sense[], context: SenseContext, t: Translate): readonly SenseLine[] {
  return senses
    .filter((sense) => sense.translations.length > 0)
    .map((sense): SenseLine => {
      const gloss = sense.gloss === null ? context.fallback : context.glossLang === context.uiLang ? sense.gloss : t('word.glossIn', { language: t(`lang.${context.glossLang}`), gloss: sense.gloss })
      return { label: [gloss, sense.archaic === true ? t('word.archaic') : ''].filter((part) => part !== '').join(' · '), translations: sense.translations.map((text) => localiseTags(text, t)).join(', ') }
    })
}

/** The line under a found word: what it means, and why it was found when that is not plain (a form of it, a form once the accents are set aside, a word no longer in use). */
export function hitDescriptionOf(hit: Pick<SearchHit, 'gloss' | 'archaic'> & { readonly match?: SearchHit['match'] }, typed: string, t: Translate): string {
  const gloss = localiseTags(hit.gloss, t)
  if (hit.match === 'form') return t('dict.hit.form', { typed, gloss })
  if (hit.match === 'form-accent') return t('dict.hit.formAccent', { typed, gloss })
  return hit.archaic === true ? t('dict.hit.archaic', { gloss }) : gloss
}

/** The sources whose credit, origin and changes the app says in its own languages; another source reads as the hub wrote it. */
const TRANSLATED_SOURCES: readonly string[] = ['wikdict']

export interface SourceText {
  readonly credit: string
  readonly origin: string
  readonly changes: string
  /** The licence by its own name, which is not translated: it is the name of a legal text. */
  readonly licence: string
}

export function sourceTextOf(source: DictionarySource, t: Translate): SourceText {
  const ours = TRANSLATED_SOURCES.includes(source.id)
  const said = (part: 'credit' | 'origin' | 'changes'): string => (ours ? t(`sources.${source.id}.${part}`) : source[part])
  return { credit: said('credit'), origin: said('origin'), changes: said('changes'), licence: `${source.licenceName} (${source.licence})` }
}

/** The credit of the source whose data is on screen (the licence asks for it); null when everything shown is ours. */
export function creditOf(sourceId: string | null, t: Translate): string | null {
  const source = DICTIONARY_SOURCES.find((s) => s.id === sourceId)
  return source === undefined ? null : sourceTextOf(source, t).credit
}

export interface SourceLink {
  readonly id: string
  readonly label: string
  readonly url: string
}

/** The pages a source card links: the source, where it takes its data from, and the licence. */
export function sourceLinksOf(source: DictionarySource, t: Translate): readonly SourceLink[] {
  return [
    { id: 'site', label: `${t('sources.site')} · ${source.name}`, url: source.url },
    ...source.originLinks.map((link, i): SourceLink => ({ id: `origin-${i}`, label: `${t('sources.origin')} · ${link.name}`, url: link.url })),
    { id: 'licence', label: `${t('sources.licence')} · ${source.licence}`, url: source.licenceUrl },
  ]
}

export interface FriendsKeeper<F> {
  /** The hub answered with the false friends of a pair. */
  readonly offer: (pair: string, entries: readonly F[]) => void
  /** The phone's storage became ready, or stopped being so. */
  readonly storage: (ready: boolean) => void
}

/**
 * Keeps the hub's false friends on the phone whenever both are there: an answer that came before the
 * storage was ready is saved as soon as it is, once, so a later start without the hub still warns.
 */
export function createFriendsKeeper<F>(save: (pair: string, entries: readonly F[]) => void): FriendsKeeper<F> {
  let ready = false
  const waiting = new Map<string, readonly F[]>()
  const flush = (): void => {
    if (!ready) return
    for (const [pair, entries] of waiting) save(pair, entries)
    waiting.clear()
  }
  return {
    offer: (pair, entries) => {
      waiting.set(pair, entries)
      flush()
    },
    storage: (next) => {
      ready = next
      flush()
    },
  }
}
