/**
 * Sentence cards: a sentence of the course with a gap, a few words to choose from, and why one is right. They are
 * made from the sentences and the `governs` the course already holds, by a pure function with no screen in it, so
 * the app, the hub and a notification make the SAME card (same id) from the same content.
 *
 * Nothing is guessed: a sentence with any doubt about its gap or about one of its options gives no card.
 */
import type { Language, Level, LevelContent } from '../content-schema.js'
import type { Exercise } from '../content/exercise.js'
import { BLANK } from '../content/exercise.js'
import type { Governs, LessonItem } from '../content/item.js'
import { profileOf, shownTerm, stripAccents } from '../languages/index.js'
import { impossibleBefore, phraseOf, WRONG_WITH } from './german.js'
import { whyPreposition } from './texts.js'

/** What the gap asks for. Only prepositions are made today; `word` is for a gap on the word itself. */
export type SentenceKind = 'word' | 'preposition'

export interface SentenceCard {
  /** Stable: the item and the sentence, whatever their place in the course. */
  readonly id: string
  readonly kind: SentenceKind
  readonly level: Level
  /** The item the gap is about, and the lesson that teaches it. */
  readonly itemId: string
  readonly lessonId: string
  /** The sentence with one `___`. */
  readonly sentence: string
  /** The sentence written whole. */
  readonly full: string
  readonly translation: string
  readonly answer: string
  /** The answer among the others, in an order fixed by the id. */
  readonly options: readonly string[]
  readonly explanation: string
}

/** The longest option of a card: three of them fit on one line as the buttons of a phone notification. */
export const MAX_SENTENCE_OPTION_LENGTH = 10
/** The least and the most options of a card. A notification shows exactly the least. */
export const NOTIFICATION_OPTIONS = 3
export const SENTENCE_OPTIONS = 4

export interface SentenceCardsInput {
  /** The levels of ONE pair. */
  readonly modules: readonly LevelContent[]
  /** Which items to ask about (the words already met); every one when absent. */
  readonly accepts?: (itemId: string) => boolean
  /** The most options a card may have: `SENTENCE_OPTIONS`, or `NOTIFICATION_OPTIONS` for a notification. Never fewer than three. */
  readonly options?: typeof NOTIFICATION_OPTIONS | typeof SENTENCE_OPTIONS
}

interface Sentence {
  readonly text: string
  readonly translation: string
}

interface Source {
  readonly item: LessonItem
  readonly governs: Governs & { readonly preposition: string }
  readonly level: Level
  readonly lessonId: string
}

/** A stable number for a text (FNV-1a). */
function hashOf(text: string): number {
  let hash = 2166136261
  for (const char of text) hash = Math.imul(hash ^ (char.codePointAt(0) ?? 0), 16777619) >>> 0
  return hash
}

const endMark = /[.!?]$/

/** The sentence of an exercise that is written in both languages, or null. A translation with a hint in it (`verbo + «mit»`) would give the gap away. */
function sentenceOf(exercise: Exercise): Sentence | null {
  const pair = ((): Sentence | null => {
    switch (exercise.type) {
      case 'translate':
        return { text: exercise.full, translation: exercise.prompt }
      case 'listening':
        return { text: exercise.spoken, translation: exercise.options[exercise.answer] ?? '' }
      case 'reorder':
        return { text: exercise.answer.join(' '), translation: exercise.prompt }
      default:
        return null
    }
  })()
  if (pair === null || pair.translation === '' || /[(«]/.test(pair.translation)) return null
  const mark = endMark.exec(pair.translation)?.[0] ?? '.'
  return endMark.test(pair.text) ? pair : { ...pair, text: `${pair.text}${mark}` }
}

const lettersOf = (text: string): readonly string[] => stripAccents(text).split(/[^\p{L}]+/u).filter((w) => w.length > 3)

/** The written forms of the governing word: at least one must be in a sentence that was not written for it. */
function saysItem(text: string, item: LessonItem): boolean {
  const forms = item.kind === 'word' && item.pos === 'verb' ? [item.term, item.participle ?? '', item.preterite ?? '', ...Object.values(item.present ?? {})] : [item.term]
  const starts = forms.flatMap(lettersOf).map((w) => w.slice(0, 4))
  return lettersOf(text).some((w) => starts.includes(w.slice(0, 4)))
}

interface Gap {
  readonly sentence: string
  readonly next: string
}

/** The sentence with its preposition taken out, or null when the gap would not be certain. */
function gapOf(text: string, preposition: string): Gap | null {
  const words = text.split(' ')
  const bare = (word: string): string => word.replace(/[^\p{L}]/gu, '').toLowerCase()
  const at = words.findIndex((word) => word === preposition)
  // Once in the whole sentence, never its first word, and never the infinitive's `um ... zu`.
  if (at < 1 || words.filter((word) => bare(word) === preposition).length !== 1) return null
  if (preposition === 'um' && words.some((word) => bare(word) === 'zu')) return null
  const next = words[at + 1]
  if (next === undefined) return null
  return { sentence: words.map((word, i) => (i === at ? BLANK : word)).join(' '), next: next.replace(/[.,!?;:]+$/, '') }
}

/** The words that are certainly wrong in the gap: checked with this word, or impossible before the case that follows. */
function wrongOptions(source: Source, next: string, alsoRight: ReadonlySet<string>): readonly string[] | null {
  const phrase = phraseOf(next)
  // The case shown is not the governed one: here the preposition is another one's (`auf dem Bahnhof warten`).
  if (phrase === null || (phrase.case !== null && phrase.case !== source.governs.case)) return null
  const wrong = [...(WRONG_WITH[source.item.id] ?? []), ...impossibleBefore(phrase)]
  return [...new Set(wrong)].filter((option) => !alsoRight.has(option) && option.length <= MAX_SENTENCE_OPTION_LENGTH)
}

/**
 * The meaning alone. Some words of the course also write their use there (`sich beschäftigen (mit + dat.): occuparsi (di)`,
 * `geloso (eifersüchtig auf + acc.: di)`), which the explanation already says.
 */
function meaningOf(item: LessonItem, lemma: string): string {
  const own = item.meaning.startsWith(lemma) ? item.meaning.replace(/^[^:]*: /, '') : item.meaning
  return own.replace(/ ?\([^)]*\+[^)]*\)/g, '').trim() || item.meaning
}

function cardOf(source: Source, sentence: Sentence, alsoRight: ReadonlySet<string>, known: Language, learned: Language, most: number): SentenceCard | null {
  const { item, governs } = source
  const lemma = shownTerm(profileOf(learned), item)
  if (governs.preposition.length > MAX_SENTENCE_OPTION_LENGTH) return null
  const gap = gapOf(sentence.text, governs.preposition)
  const wrong = gap === null ? null : wrongOptions(source, gap.next, alsoRight)
  if (gap === null || wrong === null || wrong.length < NOTIFICATION_OPTIONS - 1) return null
  const id = `gap-${item.id}-${hashOf(sentence.text).toString(36)}`
  const options = [governs.preposition, ...wrong.slice(0, most - 1)].toSorted((a, b) => hashOf(`${id}|${a}`) - hashOf(`${id}|${b}`))
  return {
    id,
    kind: 'preposition',
    level: source.level,
    itemId: item.id,
    lessonId: source.lessonId,
    sentence: gap.sentence,
    full: sentence.text,
    translation: sentence.translation,
    answer: governs.preposition,
    options,
    explanation: whyPreposition(known, lemma, governs.preposition, governs.case, meaningOf(item, lemma)),
  }
}

/** Whether sentence cards are made for this learned language: elsewhere nothing about them is offered. */
export const makesSentences = (learned: string | null): boolean => learned === 'de'

/** Every card the levels give, in the order of the course; one per sentence. Nothing for a language whose prepositions nobody described. */
export function sentenceCards({ modules, accepts, options = SENTENCE_OPTIONS }: SentenceCardsInput): readonly SentenceCard[] {
  const [first] = modules
  if (first === undefined || !makesSentences(first.to)) return []
  const lessons = modules.flatMap((m) => m.units.flatMap((u) => u.lessons.map((lesson) => ({ lesson, level: m.level }))))
  const prepositions = new Map<string, Set<string>>()
  const written = new Map<string, Sentence[]>()
  for (const { lesson } of lessons) {
    for (const { term, governs } of lesson.items) {
      if (governs?.preposition !== undefined) prepositions.set(term, (prepositions.get(term) ?? new Set()).add(governs.preposition))
    }
    for (const exercise of lesson.exercises) {
      const sentence = sentenceOf(exercise)
      if (sentence !== null) for (const id of exercise.items) written.set(id, [...(written.get(id) ?? []), sentence])
    }
  }
  const cards = new Map<string, SentenceCard>()
  for (const { lesson, level } of lessons) {
    for (const item of lesson.items) {
      const preposition = item.governs?.preposition
      if (item.governs === undefined || preposition === undefined || accepts?.(item.id) === false) continue
      const source: Source = { item, governs: { ...item.governs, preposition }, level, lessonId: lesson.id }
      const sentences: readonly Sentence[] = [...item.examples, ...(written.get(item.id) ?? []).filter((s) => saysItem(s.text, item))]
      for (const sentence of sentences) {
        const card = cardOf(source, sentence, prepositions.get(item.term) ?? new Set(), first.from, first.to, options)
        if (card !== null && !cards.has(card.sentence)) cards.set(card.sentence, card)
      }
    }
  }
  return [...cards.values()]
}
