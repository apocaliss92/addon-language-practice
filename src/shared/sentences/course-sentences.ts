/**
 * The sentences the course already holds, each with its translation: the examples of its items and the exercises
 * that are written in both languages. Read by the sentence cards and by the help of a card that keeps failing.
 */
import type { LevelContent } from '../content-schema.js'
import type { Exercise } from '../content/exercise.js'
import type { Item } from '../content/item.js'
import { stripAccents } from '../languages/index.js'

export interface Sentence {
  readonly text: string
  readonly translation: string
}

const endMark = /[.!?]$/

/** The sentence of an exercise that is written in both languages, or null. A translation with a hint in it (`verbo + «mit»`) would give the gap away. */
export function sentenceOf(exercise: Exercise): Sentence | null {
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
export function saysItem(text: string, item: Item): boolean {
  const forms = item.kind === 'word' && item.pos === 'verb' ? [item.term, item.participle ?? '', item.preterite ?? '', ...Object.values(item.present ?? {})] : [item.term]
  const starts = forms.flatMap(lettersOf).map((w) => w.slice(0, 4))
  return lettersOf(text).some((w) => starts.includes(w.slice(0, 4)))
}

/** The least letters of a word looked for in sentences that were not written for it: a shorter one is too often another word. */
const LEAST_LETTERS = 4

/** The written forms that are this word and no other: a verb only as its infinitive and its participle (`macht auf` is not `machen`). */
function certainForms(item: Item): readonly string[] {
  if (item.kind !== 'word') return []
  const forms = item.pos === 'noun' ? [item.term, item.plural ?? ''] : item.pos === 'verb' ? [item.term, item.participle ?? ''] : [item.term]
  return forms.filter((form) => form.length >= LEAST_LETTERS && !form.includes(' '))
}

const wordsOf = (text: string): readonly string[] => text.split(/[^\p{L}]+/u)
const sameSentence = (text: string): string => wordsOf(text).join(' ').trim().toLowerCase()

/**
 * Up to `most` sentences of the course where the item occurs, other than `shown`: its own other examples first, then the
 * exercises written for it, then any sentence that has the very word in it. In the order of the course, no sentence twice.
 */
export function otherSentences(item: Item, modules: readonly LevelContent[], shown: string | null, most: number): readonly Sentence[] {
  const lessons = modules.flatMap((m) => m.units.flatMap((u) => u.lessons))
  const written = lessons.flatMap((lesson) => lesson.exercises.flatMap((exercise) => {
    const sentence = sentenceOf(exercise)
    return sentence === null ? [] : [{ sentence, items: exercise.items }]
  }))
  // A form that is also another item's (`hängen` in its two senses) proves nothing about this one.
  const others = new Set(lessons.flatMap((lesson) => lesson.items.flatMap((other) => (other.id === item.id ? [] : certainForms(other)))))
  const forms = new Set(certainForms(item).filter((form) => !others.has(form)))
  const hasForm = ({ text }: Sentence): boolean => wordsOf(text).some((word) => forms.has(word))
  const candidates = [
    ...item.examples,
    ...written.filter(({ sentence, items }) => items.includes(item.id) && (hasForm(sentence) || saysItem(sentence.text, item))).map(({ sentence }) => sentence),
    ...(forms.size === 0 ? [] : [...lessons.flatMap((lesson) => lesson.items.flatMap((other) => other.examples)), ...written.map(({ sentence }) => sentence)].filter(hasForm)),
  ]
  const seen = new Set(shown === null ? [] : [sameSentence(shown)])
  const out: Sentence[] = []
  for (const { text, translation } of candidates) {
    const key = sameSentence(text)
    if (out.length >= most) break
    // The word alone is not a sentence, and says nothing new.
    if (seen.has(key) || key === sameSentence(item.term)) continue
    seen.add(key)
    out.push({ text, translation })
  }
  return out
}
