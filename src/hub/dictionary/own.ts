/**
 * Our own reviewed words of one pair, as the dictionary searches them: read once from the built content
 * the hub already serves, kept in memory (a few thousand items, measured in `scripts/measure-dictionary.ts`).
 */
import { splitPair, type Language } from '../../shared/content/common.js'
import { CatalogSchema } from '../../shared/content/catalog.js'
import { gendersOf, isNoun, isVerb, type Gender, type Idiom, type LessonItem } from '../../shared/content/item.js'
import { IdiomDeckSchema } from '../../shared/content/lesson.js'
import { readUnit } from '../../shared/content/read.js'
import { foldWord, nearWord } from '../../shared/dictionary/fold.js'
import type { DictPos } from '../../shared/dictionary/ids.js'
import type { Forms } from '../../shared/dictionary/schema.js'
import { profileOf } from '../../shared/languages/index.js'
import type { ContentSource } from '../routes.js'
import { PLACE, askedOf, keyOf, placeOf, type Place, type WordKey } from './place.js'

export interface OwnWord {
  readonly item: LessonItem
  readonly pos: DictPos
  readonly fold: string
  /** The headword as the search rule reads it. */
  readonly head: WordKey
  readonly genders: readonly Gender[]
  readonly forms: Forms
  readonly formFolds: readonly string[]
  /**
   * The forms our content carries, as written: the plural and the genitive of a noun; of a verb the
   * present forms that are written out (the irregular ones), the preterite and the participle; the
   * comparative and superlative of an adjective. A regular form is not written in the content, so without
   * a pack it is not found (`ihr fahrt`).
   */
  readonly formKeys: readonly WordKey[]
  /** The meaning, part by part (`gatto, micio` is two), without a leading article. */
  readonly meanings: readonly WordKey[]
}

export interface OwnMatch {
  readonly word: OwnWord
  readonly place: Place
}

export interface OwnIndex {
  readonly learned: Language
  readonly known: Language
  readonly byId: ReadonlyMap<string, OwnWord>
  /** The item of a headword and part of speech, when we have it: what replaces the dictionary's entry. */
  same(fold: string, pos: DictPos, head: string): OwnWord | null
  /** By the word, in the learned language. */
  byTerm(query: string): readonly OwnMatch[]
  /** By the meaning, in the known language. */
  byMeaning(query: string): readonly OwnMatch[]
  /** Our idioms with one of these words in them. */
  idiomsWith(folds: readonly string[]): readonly Idiom[]
  /** Parts of the content that could not be read: logged by the caller, never fatal. */
  readonly unreadable: readonly string[]
}

const MAX_PREFIX_OWN = 100
const MAX_IDIOMS = 12
const LEVEL_ORDER = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2']

const posOf = (item: LessonItem): DictPos => (item.kind === 'phrase' ? 'phrase' : item.pos)

function formsOf(item: LessonItem, language: Language): { readonly forms: Forms; readonly all: readonly string[] } {
  if (isNoun(item)) {
    const forms: Forms = { ...(typeof item.plural === 'string' ? { plural: item.plural } : {}), ...(item.genitive !== undefined ? { genitive: item.genitive } : {}) }
    return { forms, all: Object.values(forms) }
  }
  if (isVerb(item)) {
    const third = profileOf(language).persons[2]
    const present = third === undefined ? undefined : item.present?.[third]
    const forms: Forms = { ...(present !== undefined ? { present } : {}), ...(item.preterite !== undefined ? { preterite: item.preterite } : {}), ...(item.participle !== undefined ? { participle: item.participle } : {}) }
    return { forms, all: [...Object.values(item.present ?? {}), ...(item.preterite !== undefined ? [item.preterite] : []), ...(item.participle !== undefined ? [item.participle] : [])] }
  }
  if (item.kind === 'word' && item.pos === 'adjective') return { forms: {}, all: [item.comparative, item.superlative].filter((form) => form !== undefined) }
  return { forms: {}, all: [] }
}

/** `il gatto, il micio (fam.)` as `gatto` and `micio`. */
function meaningParts(meaning: string, known: Language): OwnWord['meanings'] {
  const articles = profileOf(known).articleForms
  return meaning
    .replace(/\([^)]*\)/g, ' ')
    .split(/[,;/]/)
    .map((part) => part.trim().replace(/\s+/g, ' '))
    .map((part) => {
      const [first, ...rest] = part.split(' ')
      const elided = part.match(/^(\p{L}+')(.+)$/u)
      if (elided?.[1] !== undefined && elided[2] !== undefined && articles.has(elided[1].toLowerCase())) return elided[2]
      return first !== undefined && rest.length > 0 && articles.has(first.toLowerCase()) ? rest.join(' ') : part
    })
    .filter((part) => part !== '')
    .map(keyOf)
}

const byLevelThenTerm = (a: OwnMatch, b: OwnMatch): number =>
  PLACE[a.place] - PLACE[b.place] || LEVEL_ORDER.indexOf(a.word.item.level) - LEVEL_ORDER.indexOf(b.word.item.level) || (a.word.fold < b.word.fold ? -1 : a.word.fold > b.word.fold ? 1 : 0)

function parse(content: ContentSource, path: string): unknown {
  const bytes = content.read(path)
  if (bytes === null) return undefined
  try {
    const value: unknown = JSON.parse(bytes.toString('utf8'))
    return value
  } catch {
    return undefined
  }
}

const tokens = (text: string): string[] => foldWord(text).split(/[^\p{L}\p{N}]+/u).filter((token) => token !== '')

export function loadOwn(content: ContentSource, pair: string): OwnIndex | null {
  const parts = splitPair(pair)
  if (parts === null) return null
  const { from: known, to: learned } = parts
  const unreadable: string[] = []
  const catalog = CatalogSchema.safeParse(parse(content, 'catalog.json'))
  const levels = catalog.success ? catalog.data.levels.filter((level) => level.pair === pair) : []
  if (!catalog.success) unreadable.push('catalog.json')
  const byId = new Map<string, OwnWord>()
  const idioms: Idiom[] = []
  for (const level of levels) {
    const dir = `${pair}/${level.level.toLowerCase()}`
    for (const unit of level.units) {
      const read = readUnit(parse(content, `${dir}/${unit.id}.json`))
      if (!read.ok) {
        unreadable.push(`${dir}/${unit.id}.json`)
        continue
      }
      for (const item of read.value.lessons.flatMap((lesson) => lesson.items)) {
        if (byId.has(item.id)) continue
        const { forms, all } = formsOf(item, learned)
        const fold = foldWord(item.term)
        byId.set(item.id, {
          item,
          pos: posOf(item),
          fold,
          head: keyOf(item.term),
          genders: isNoun(item) ? gendersOf(item) : [],
          forms,
          formFolds: [...new Set(all.map(foldWord))].filter((form) => form !== fold),
          formKeys: all.map(keyOf).filter((form) => form.near !== nearWord(item.term)),
          meanings: meaningParts(item.meaning, known),
        })
      }
    }
    if (level.idioms !== null) {
      const deck = IdiomDeckSchema.safeParse(parse(content, `${dir}/idioms.json`))
      if (deck.success) idioms.push(...deck.data.idioms)
      else unreadable.push(`${dir}/idioms.json`)
    }
  }
  const words = [...byId.values()]
  const sameKey = (fold: string, pos: DictPos, head: string): string => `${fold}\u0000${pos}\u0000${head}`
  const bySame = new Map<string, OwnWord>()
  for (const word of words) if (!bySame.has(sameKey(word.fold, word.pos, word.item.term))) bySame.set(sameKey(word.fold, word.pos, word.item.term), word)
  const idiomsByToken = new Map<string, Idiom[]>()
  for (const idiom of idioms) for (const token of new Set(tokens(idiom.term))) idiomsByToken.set(token, [...(idiomsByToken.get(token) ?? []), idiom])

  const collect = (query: string, language: Language, headsOf: (word: OwnWord) => readonly WordKey[], withForms: boolean): OwnMatch[] => {
    const asked = askedOf(query, language)
    const found: OwnMatch[] = []
    let prefixes = 0
    for (const word of words) {
      const place = placeOf(asked, headsOf(word), withForms ? word.formKeys : [])
      if (place === null) continue
      if (PLACE[place] >= PLACE.prefix) prefixes += 1
      found.push({ word, place })
    }
    const sorted = found.toSorted(byLevelThenTerm)
    return prefixes <= MAX_PREFIX_OWN ? sorted : sorted.slice(0, sorted.length - (prefixes - MAX_PREFIX_OWN))
  }

  return {
    learned,
    known,
    byId,
    same: (fold, pos, head) => bySame.get(sameKey(fold, pos, head)) ?? null,
    byTerm: (query) => collect(query, learned, (word) => [word.head], true),
    byMeaning: (query) => collect(query, known, (word) => word.meanings, false),
    idiomsWith: (folds) => [...new Set(folds.flatMap((fold) => idiomsByToken.get(fold) ?? []))].slice(0, MAX_IDIOMS),
    unreadable,
  }
}

