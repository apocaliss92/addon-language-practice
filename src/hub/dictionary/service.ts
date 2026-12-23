/**
 * The dictionary the routes answer from: our own reviewed words and the free dictionary pack, merged.
 *
 * - Our item wins over the pack's entry of the same headword and part of speech: the hit and the page are
 *   ours (level, forms, examples), and what the pack says about the word is listed under it.
 * - A search answers in tiers: the word as typed, the word but for accents, the word it is a form of, then
 *   the words that start with it; within a tier ours come first, then the pack's by importance.
 * - A search runs at most three statements on the pack whatever it finds, and a word page a fixed handful.
 * - With no pack installed our own words still answer, and the reply says `full: false`: an empty list
 *   then means "the dictionary is not installed", never "no such word". `pack` says whether it is absent
 *   or damaged.
 * - A pack that fails while it is read closes itself (`install.ts`) and throws `PackDamaged`: the question
 *   is asked again and answered without it, so a damaged pack is one warning in the log and never an error
 *   on every search.
 */
import { splitPair, type Language } from '../../shared/content/common.js'
import { foldWord, queryFolds } from '../../shared/dictionary/fold.js'
import { isDictionaryId } from '../../shared/dictionary/ids.js'
import { MAX_OFFSET, MAX_REVIEW_MEANING, MAX_REVIEW_TERM, type FalseFriend, type FalseFriendsFile, type Match, type PackState, type SearchHit, type SearchQuery, type SearchReply, type Sense, type WordPage, type WordQuery, type WordReply } from '../../shared/dictionary/schema.js'
import { WIKDICT_SOURCE } from '../../shared/dictionary/sources.js'
import { facetsOf, profileOf } from '../../shared/languages/index.js'
import type { ContentSource } from '../routes.js'
import { loadOwn, type OwnIndex, type OwnWord } from './own.js'
import { PackDamaged, type PackHandle, type PackRow } from './pack.js'

export interface PackSet {
  /** The pack whose headwords are in `head`, translated into `target`; null when it is not installed. */
  get(head: Language, target: Language): PackHandle | null
  /** Why `get` answers what it answers: `ready` with a pack, else `absent` or `damaged`. */
  state(head: Language, target: Language): PackState
}

/** A pack closes itself when it fails; each question touches two packs at most, so the third try is never needed. */
const MAX_TRIES = 3

function withoutDamaged<T>(run: () => T): T {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return run()
    } catch (error) {
      if (!(error instanceof PackDamaged) || attempt >= MAX_TRIES) throw error
    }
  }
}

export interface DictionaryDeps {
  readonly content: ContentSource
  readonly packs: PackSet
  readonly falseFriends: (pair: string) => FalseFriendsFile | null
  readonly log?: (message: string) => void
}

export interface Dictionary {
  search(query: SearchQuery): SearchReply
  word(query: WordQuery): WordReply
}

/** The most rows one tier takes from the pack: a word has a handful of homographs, never this many. */
const TIER_ROWS = 50
const GLOSS_TRANSLATIONS = 3
const TIER: Readonly<Record<Match, number>> = { exact: 0, accent: 1, form: 2, prefix: 3 }

const pair2 = (folds: readonly string[]): readonly [string, string] => {
  const first = folds[0] ?? ''
  return [first, folds[1] ?? first]
}
const cut = (text: string, max: number): string => (text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`)
const glossOf = (senses: readonly Sense[]): string => [...new Set(senses.flatMap((sense) => sense.translations))].slice(0, GLOSS_TRANSLATIONS).join(', ')
const lowerOf = (text: string): string => text.normalize('NFC').trim().toLowerCase()

const ownHit = (word: OwnWord, lang: Language, match: Match): SearchHit => ({ id: word.item.id, source: 'own', lang, head: word.item.term, pos: word.pos, genders: [...word.genders], gloss: word.item.meaning, level: word.item.level, match })
const packHit = (row: PackRow, lang: Language, match: Match): SearchHit => ({ id: row.key, source: 'wikdict', lang, head: row.head, pos: row.pos, genders: [...row.genders], gloss: glossOf(row.senses), level: null, match })

interface Friends {
  readonly ofLearned: ReadonlyMap<string, FalseFriend>
  readonly ofKnown: ReadonlyMap<string, FalseFriend>
}

export function createDictionary(deps: DictionaryDeps): Dictionary {
  const owns = new Map<string, OwnIndex | null>()
  const ownOf = (pair: string): OwnIndex | null => {
    const cached = owns.get(pair)
    if (cached !== undefined) return cached
    const loaded = loadOwn(deps.content, pair)
    for (const path of loaded?.unreadable ?? []) deps.log?.(`dictionary: ${path} cannot be read, its words are left out`)
    owns.set(pair, loaded)
    return loaded
  }
  const friends = new Map<string, Friends>()
  const friendsOf = (pair: string): Friends => {
    const cached = friends.get(pair)
    if (cached !== undefined) return cached
    const entries = deps.falseFriends(pair)?.entries ?? []
    const built: Friends = { ofLearned: new Map(entries.map((entry) => [foldWord(entry.word), entry])), ofKnown: new Map(entries.map((entry) => [foldWord(entry.looksLike), entry])) }
    friends.set(pair, built)
    return built
  }

  function search(query: SearchQuery): SearchReply {
    const parts = splitPair(query.pair)
    if (parts === null) return { hits: [], nextOffset: null, full: false, pack: 'absent' }
    const { from: known, to: learned } = parts
    const inLearned = query.lang === learned
    const pack = deps.packs.get(query.lang, inLearned ? known : learned)
    const state = deps.packs.state(query.lang, inLearned ? known : learned)
    const own = ownOf(query.pair)
    const lower = lowerOf(query.q)
    const folds = queryFolds(query.q)
    const two = pair2(folds)

    // The fixed part: everything but the pack's prefix tier. It is the same on every page of a query.
    const fixed = new Map<string, SearchHit>()
    const put = (hit: SearchHit): void => {
      const seen = fixed.get(hit.id)
      if (seen === undefined || TIER[hit.match] < TIER[seen.match]) fixed.set(hit.id, hit)
    }
    const ours = (row: PackRow): OwnWord | null => (inLearned ? (own?.same(row.fold, row.pos, row.head) ?? null) : null)
    const putRow = (row: PackRow, match: Match): void => {
      const mine = ours(row)
      put(mine === null ? packHit(row, query.lang, match) : ownHit(mine, learned, match))
    }
    for (const found of inLearned ? (own?.byTerm(lower, folds) ?? []) : (own?.byMeaning(lower, folds) ?? [])) put(ownHit(found.word, learned, found.match))
    if (pack !== null && two[0] !== '') {
      for (const row of pack.byFolds(two, TIER_ROWS)) putRow(row, row.head.normalize('NFC').toLowerCase() === lower ? 'exact' : 'accent')
      for (const row of pack.byForms(two, TIER_ROWS)) putRow(row, 'form')
    }
    // Stable: within a tier ours first (they went in first, by level), then the pack's by importance.
    const ordered = [...fixed.values()].map((hit, index) => ({ hit, index })).toSorted((a, b) => TIER[a.hit.match] - TIER[b.hit.match] || (a.hit.source === b.hit.source ? a.index - b.index : a.hit.source === 'own' ? -1 : 1)).map(({ hit }) => hit)

    const page = ordered.slice(query.offset, query.offset + query.limit)
    const room = query.limit - page.length
    let more = query.offset + query.limit < ordered.length
    if (pack !== null && two[0] !== '') {
      // One row more than the page takes says whether another page exists.
      const rows = pack.byPrefix(two, room + 1, Math.max(0, query.offset - ordered.length))
      more = more || rows.length > room
      for (const row of rows.slice(0, room)) {
        const mine = ours(row)
        const id = mine === null ? row.key : mine.item.id
        if (!fixed.has(id)) page.push(mine === null ? packHit(row, query.lang, 'prefix') : ownHit(mine, learned, 'prefix'))
      }
    }
    const next = query.offset + query.limit
    return { hits: page, nextOffset: more && next <= MAX_OFFSET ? next : null, full: pack !== null, pack: state }
  }

  function ownPage(pair: string, own: OwnIndex, word: OwnWord, pack: PackHandle | null): WordPage {
    const { item } = word
    const rows = pack === null ? [] : pack.byFolds([word.fold, word.fold], TIER_ROWS).filter((row) => row.head === item.term)
    const twin = rows.find((row) => row.pos === word.pos)
    const forms = { ...twin?.forms, ...word.forms }
    const moreForms = twin === undefined || pack === null ? [] : pack.formFolds(twin.id)
    const idioms = own.idiomsWith([word.fold, ...word.formFolds, ...moreForms])
    return {
      id: item.id,
      source: 'own',
      lang: own.learned,
      head: item.term,
      pos: word.pos,
      genders: [...word.genders],
      forms,
      senses: [{ gloss: null, translations: [item.meaning] }],
      item,
      level: item.level,
      examples: item.examples,
      reviewKeys: facetsOf(profileOf(own.learned), item).map((facet) => `${item.id}:${facet}`),
      reviewWord: null,
      more: rows.flatMap((row) => row.senses),
      idioms: idioms.map((idiom) => ({ id: idiom.id, term: idiom.term, meaning: idiom.meaning, level: idiom.level })),
      falseFriend: friendsOf(pair).ofLearned.get(word.fold) ?? null,
      credit: rows.length > 0 ? WIKDICT_SOURCE.id : null,
    }
  }

  function packPage(pair: string, own: OwnIndex | null, row: PackRow, pack: PackHandle, learned: Language): WordPage {
    const reviewable = pack.head === learned
    const meaning = glossOf(row.senses)
    const gender = row.genders[0]
    const idioms = reviewable && own !== null ? own.idiomsWith([row.fold, ...pack.formFolds(row.id)]) : []
    return {
      id: row.key,
      source: 'wikdict',
      lang: pack.head,
      head: row.head,
      pos: row.pos,
      genders: [...row.genders],
      forms: row.forms,
      senses: [...row.senses],
      item: null,
      level: null,
      examples: [],
      reviewKeys: reviewable ? [`${row.key}:recognise`, `${row.key}:produce`] : [],
      reviewWord: reviewable && meaning !== '' ? { term: cut(row.head, MAX_REVIEW_TERM), meaning: cut(meaning, MAX_REVIEW_MEANING), pos: row.pos, ...(gender !== undefined ? { gender } : {}) } : null,
      more: [],
      idioms: idioms.map((idiom) => ({ id: idiom.id, term: idiom.term, meaning: idiom.meaning, level: idiom.level })),
      falseFriend: (reviewable ? friendsOf(pair).ofLearned : friendsOf(pair).ofKnown).get(row.fold) ?? null,
      credit: WIKDICT_SOURCE.id,
    }
  }

  function word(query: WordQuery): WordReply {
    const parts = splitPair(query.pair)
    if (parts === null) return { found: false, full: false, pack: 'absent' }
    const { from: known, to: learned } = parts
    const learnedPack = deps.packs.get(learned, known)
    const learnedState = deps.packs.state(learned, known)
    const own = ownOf(query.pair)
    if (!isDictionaryId(query.id)) {
      const mine = own?.byId.get(query.id)
      if (own === null || mine === undefined) return { found: false, full: learnedPack !== null, pack: learnedState }
      return { found: true, word: ownPage(query.pair, own, mine, learnedPack), full: learnedPack !== null, pack: learnedState }
    }
    const lang = query.id.split('.')[1]
    if (lang !== learned && lang !== known) return { found: false, full: learnedPack !== null, pack: learnedState }
    const pack = lang === learned ? learnedPack : deps.packs.get(known, learned)
    const state = lang === learned ? learnedState : deps.packs.state(known, learned)
    if (pack === null) return { found: false, full: false, pack: state }
    const row = pack.byKey(query.id)
    return row === null ? { found: false, full: true, pack: state } : { found: true, word: packPage(query.pair, own, row, pack, learned), full: true, pack: state }
  }

  return { search: (query) => withoutDamaged(() => search(query)), word: (query) => withoutDamaged(() => word(query)) }
}
