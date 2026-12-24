/**
 * The words the course has taught by a given place, and the first lesson each came from: the forms of its
 * items, and every word its phrases and example sentences show. A story is read against it, once by the check
 * (is this word new?) and once by the build (which lessons does this story rest on?).
 */
import type { Language } from '../shared/content/common.js'
import type { LessonItem } from '../shared/content/item.js'
import type { FormTag, WordForm } from './german/forms.js'
import { GERMAN_POINT_WORDS, germanForms } from './german/forms.js'
import { GERMAN_NAMES, type NameRules } from './german/names.js'
import { lessonsOf, type LessonRef, type PairModel } from './model.js'

/** Where a word is known from: the lesson, and the items whose word it is (none for a word only an example showed). */
export interface Source {
  readonly lesson: LessonRef
  readonly items: readonly string[]
}

interface Entry extends Source {
  readonly prefix: string | null
}

interface OwnForm {
  readonly item: LessonItem
  readonly text: string
  readonly prefix: string | null
}

/** The words a story brings itself. A phrase is the words it is written with. */
const ownForms = (item: LessonItem, formsOf: FormsOf): readonly OwnForm[] =>
  item.kind === 'phrase' ? tokensOf(item.term).map((t) => ({ item, text: t.text, prefix: null })) : formsOf(item).map((f) => ({ item, text: f.text, prefix: f.prefix ?? null }))

export interface Token {
  readonly text: string
  /** The first word of a sentence, or of a quotation: its capital says nothing. */
  readonly opening: boolean
}

export type FormsOf = (item: LessonItem) => readonly WordForm[]

/** The languages whose forms the build can write out: a story needs one. */
const FORMS: Partial<Record<Language, FormsOf>> = { de: germanForms }
export const formsFor = (language: Language): FormsOf | null => FORMS[language] ?? null

/** What tells a proper name from a common word, for the languages the build can read. */
const NAMES: Partial<Record<Language, NameRules>> = { de: GERMAN_NAMES }
export const nameRulesFor = (language: Language): NameRules | null => NAMES[language] ?? null

/** The words a grammar point of a language teaches by itself, by the tag of the point. */
const POINT_WORDS: Partial<Record<Language, ReadonlyMap<string, readonly string[]>>> = { de: GERMAN_POINT_WORDS }

const WORD = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu
/** What stands before a word that opens a sentence or a quotation. */
const OPENS = /(?:^|[.!?:…„“»«"])\s*$/u

export function tokensOf(text: string): readonly Token[] {
  const normal = text.normalize('NFC')
  return [...normal.matchAll(WORD)].map((m) => ({ text: m[0], opening: OPENS.test(normal.slice(0, m.index)) }))
}

export const isNumber = (token: string): boolean => /^\d+$/.test(token)

/** The words known in a story, looked up a sentence at a time (a separated verb needs its prefix in the sentence). */
export class KnownWords {
  private constructor(private readonly entries: ReadonlyMap<string, readonly Entry[]>) {}

  /** The words of the lessons up to and including `order`. */
  static upTo(model: PairModel, formsOf: FormsOf, order: number): KnownWords {
    const lessons = lessonsOf(model).filter((l) => l.order <= order)
    const tagged = new Map<string, LessonRef>()
    for (const ref of lessons) if (ref.lesson.grammarTag !== undefined && !tagged.has(ref.lesson.grammarTag)) tagged.set(ref.lesson.grammarTag, ref)
    /**
     * The later of the item's lesson and the lesson of the grammar point; null while no lesson up to here has
     * taught that point. A tag no lesson carries at all (a pair without a spine, a tag the spine does not
     * have) is the same case: the form is not known, it never counts as taught for want of a lesson.
     */
    const from = (ref: LessonRef, tag: FormTag | undefined): LessonRef | null => {
      if (tag === undefined) return ref
      const point = tagged.get(tag)
      return point === undefined ? null : point.order > ref.order ? point : ref
    }
    const entries = new Map<string, Entry[]>()
    const add = (key: string, entry: Entry): void => {
      const known = entries.get(key) ?? []
      entries.set(key, [...known, entry])
    }
    const show = (ref: LessonRef, sentence: string): void => {
      for (const token of tokensOf(sentence)) {
        const entry: Entry = { lesson: ref, items: [], prefix: null }
        add(token.text, entry)
        if (token.opening) add(token.text.toLowerCase(), entry)
      }
    }
    for (const [tag, ref] of tagged) for (const word of POINT_WORDS[model.to]?.get(tag) ?? []) add(word, { lesson: ref, items: [], prefix: null })
    for (const ref of lessons) {
      for (const item of ref.lesson.items) {
        for (const form of formsOf(item)) {
          const lesson = from(ref, form.tag)
          if (lesson !== null) add(form.text, { lesson, items: [item.id], prefix: form.prefix ?? null })
        }
        if (item.kind === 'phrase') show(ref, item.term)
        for (const example of item.examples) show(ref, example.text)
      }
      for (const example of ref.lesson.intro.examples) show(ref, example.text)
    }
    return new KnownWords(entries)
  }

  /** The words a story brings itself, as the same lookup. */
  static ofItems(items: readonly LessonItem[], formsOf: FormsOf): (token: Token, sentence: ReadonlySet<string>) => LessonItem | null {
    const forms = items.flatMap((item) => ownForms(item, formsOf))
    return (token, sentence) => {
      const keys = keysOf(token)
      return forms.find((f) => keys.includes(f.text) && (f.prefix === null || sentence.has(f.prefix)))?.item ?? null
    }
  }

  /** Where the word is known from: the earliest lesson, with every item it can be a form of; null when it is new. */
  find(token: Token, sentence: ReadonlySet<string>): Source | null {
    const found = keysOf(token).flatMap((key) => this.entries.get(key) ?? []).filter((e) => e.prefix === null || sentence.has(e.prefix))
    const first = found.toSorted((a, b) => a.lesson.order - b.lesson.order)[0]
    return first === undefined ? null : { lesson: first.lesson, items: [...new Set(found.flatMap((e) => e.items))].toSorted() }
  }
}

/** As written; and in lower case when the capital is only the sentence's. */
const keysOf = (token: Token): readonly string[] => (token.opening ? [token.text, token.text.toLowerCase()] : [token.text])
