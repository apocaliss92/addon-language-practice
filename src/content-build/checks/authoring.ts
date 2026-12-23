/**
 * Authoring checks: mistakes an independent reader of a unit had to correct by hand. A lesson practises each
 * item it introduces, a hint is not the answer, an exercise shows the items it names, a tile carries no final
 * punctuation, and a listening key agrees with the translation the course already gives of the spoken text.
 */
import { normalizeAnswer } from '../../shared/answer-check.js'
import { BLANK, type Exercise } from '../../shared/content/exercise.js'
import type { Item } from '../../shared/content/item.js'
import type { Lesson } from '../../shared/content/lesson.js'
import { error, warning, type Finding } from '../findings.js'
import { exercisesOf, itemsOf, lessonsOf, type PairModel } from '../model.js'

/** Letters only, accents dropped, `ß` and the umlaut digraphs folded, so Mädchen and Maedchen are one word. */
export function foldWord(word: string): string {
  return word
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .replace(/ae/g, 'a')
    .replace(/oe/g, 'o')
    .replace(/ue/g, 'u')
}

/** Words as the answer checker reads German: an apostrophe inside a word is dropped (geht's = gehts). */
export const wordsIn = (text: string): readonly string[] => text.normalize('NFC').replace(/(?<=\p{L})['’](?=\p{L})/gu, '').match(/[\p{L}\p{N}]+/gu) ?? []

/** The trailing "(hint)" of a fill prompt, or null. */
export function hintOf(prompt: string): string | null {
  const m = /\(([^()]*)\)\s*$/.exec(prompt)
  return m === null ? null : (m[1] ?? '')
}

const ENDINGS: readonly string[] = ['', 'e', 'en', 'er', 'em', 'es', 's', 'n']

/** Whether a word of a text can be a form of `form` (a lemma, a plural, an irregular present): inflection endings allowed. */
function formMatches(word: string, form: string, verb: boolean): boolean {
  if (word === form) return true
  if (form.length < 4) return ENDINGS.some((e) => word === form + e)
  const stem = verb ? form.replace(/(en|n|e)$/, '') : form
  return stem.length >= 3 && word.startsWith(stem)
}

function formsOf(item: Item): readonly string[] {
  const forms: string[] = [item.term]
  if (item.kind === 'word' && item.pos === 'noun') forms.push(...[item.plural, item.genitive].filter((f): f is string => typeof f === 'string'))
  if (item.kind === 'word' && item.pos === 'verb') {
    forms.push(...Object.values(item.present ?? {}), ...[item.participle, item.preterite].filter((f): f is string => f !== undefined))
    // a separable verb shows its base apart from the prefix: stehe ... auf
    if (item.separable === true) for (let k = 1; k + 4 <= item.term.length; k += 1) forms.push(item.term.slice(k))
  }
  if (item.kind === 'word' && item.pos === 'adjective') forms.push(...[item.comparative, item.superlative].filter((f): f is string => f !== undefined))
  return forms
}

/** Every part of an exercise written in the learned language; what a learner reads, hears or types. */
export function germanTextOf(e: Exercise): readonly string[] {
  switch (e.type) {
    case 'choice': return [e.prompt, ...e.options]
    case 'fill': case 'idiom-complete': return [e.prompt, ...e.answers, e.full]
    case 'translate': return [...e.answers, e.full]
    case 'reorder': return [...e.words, ...e.answer, ...(e.orders ?? []).flat()]
    case 'listening': return [e.spoken]
    case 'dictation': return [e.spoken, ...e.answers]
    case 'pronunciation': return [e.phrase]
    case 'match': return e.pairs.map((p) => p.left)
    case 'gender': return [e.noun]
    case 'reading': return [e.passage, ...e.questions.flatMap((q) => [q.prompt, ...q.options])]
    case 'idiom-meaning': return [e.idiom]
  }
}

function occurs(item: Item, words: ReadonlySet<string>): boolean {
  const verb = item.kind === 'word' && item.pos === 'verb'
  const parts = (term: string): readonly string[] => wordsIn(term).map(foldWord)
  if (item.kind === 'phrase') return parts(item.term).every((p) => [...words].some((w) => formMatches(w, p, false)))
  return formsOf(item).some((form) => parts(form).every((p) => [...words].some((w) => formMatches(w, p, verb))))
}

/** (a) every item a lesson introduces is practised by at least one of its exercises. */
function unpractised(lesson: Lesson, file: string): Finding[] {
  const named = new Set(lesson.exercises.flatMap((e) => e.items))
  return lesson.items.filter((i) => !named.has(i.id)).map((i) => error('item-unpractised', file, `lesson ${lesson.id} introduces ${i.id} and no exercise of it practises it`, [lesson.id, i.id]))
}

/** (b) the bracketed hint of a fill is a gloss, never the word that goes in the blank. */
function hintGivesAnswer(e: Extract<Exercise, { type: 'fill' | 'idiom-complete' }>, file: string): Finding[] {
  const hint = hintOf(e.prompt)
  if (hint === null) return []
  const hinted = ` ${wordsIn(hint).map(foldWord).join(' ')} `
  const gives = e.answers.some((a) => {
    const w = wordsIn(a).map(foldWord)
    return w.length > 0 && hinted.includes(` ${w.join(' ')} `)
  })
  return gives ? [error('fill-hint-is-answer', file, `the hint "(${hint})" is the answer of the blank`, [e.id])] : []
}

/** (d) a tile is a word: the sentence's own punctuation is not on it. */
function tilePunctuation(e: Extract<Exercise, { type: 'reorder' }>, file: string): Finding[] {
  const tiles = [...e.words, ...e.answer, ...(e.orders ?? []).flat()]
  const bad = [...new Set(tiles.filter((t) => /[.!?,;:…]$/.test(t.trim())))]
  return bad.length === 0 ? [] : [error('reorder-tile-punctuation', file, `tile${bad.length > 1 ? 's' : ''} ${bad.map((t) => `"${t}"`).join(', ')} end${bad.length > 1 ? '' : 's'} in punctuation`, [e.id])]
}

const STOP = new Set(['il', 'lo', 'la', 'i', 'gli', 'le', 'un', 'una', 'uno', 'e', 'di', 'a', 'da', 'in', 'che', 'non', 'è', 'si'])

/** The Italian the course already gives for a German sentence, from item examples, intros, translations and pronunciation. */
export function translationsOf(model: PairModel): ReadonlyMap<string, readonly string[]> {
  const out = new Map<string, string[]>()
  const add = (german: string, known: string): void => {
    const key = normalizeAnswer(german)
    out.set(key, [...(out.get(key) ?? []), known])
  }
  for (const { lesson } of lessonsOf(model)) {
    for (const ex of lesson.intro.examples) add(ex.text, ex.translation)
    for (const item of lesson.items) for (const ex of item.examples) add(ex.text, ex.translation)
    for (const e of lesson.exercises) {
      if (e.type === 'translate') add(e.full, e.prompt)
      else if (e.type === 'reorder') add(e.answer.join(' '), e.prompt)
      else if (e.type === 'pronunciation') add(e.phrase, e.meaning)
    }
  }
  return out
}

/** (e) the right option of a listening exercise shares a word with the known translation of the spoken text. */
function listeningKey(e: Extract<Exercise, { type: 'listening' }>, file: string, known: ReadonlyMap<string, readonly string[]>): Finding[] {
  const translations = known.get(normalizeAnswer(e.spoken))
  const right = e.options[e.answer]
  if (translations === undefined || right === undefined || wordsIn(right).every((w) => /^\d+$/.test(w))) return []
  const bag = (t: string): ReadonlySet<string> => new Set(wordsIn(t).map((w) => w.toLowerCase()).filter((w) => !STOP.has(w)))
  const rightWords = bag(right)
  const shared = translations.some((t) => [...bag(t)].some((w) => rightWords.has(w)))
  return shared ? [] : [warning('listening-key-unrelated', file, `"${e.spoken}" is translated "${translations.join('" / "')}" elsewhere, but the right option is "${right}"`, [e.id])]
}

export function checkAuthoring(model: PairModel): Finding[] {
  const findings: Finding[] = []
  const known = translationsOf(model)
  const items = new Map(itemsOf(model).map((r) => [r.item.id, r.item]))
  for (const { lesson, file } of lessonsOf(model)) findings.push(...unpractised(lesson, file))
  for (const { exercise: e, file } of exercisesOf(model)) {
    if (e.type === 'fill' || e.type === 'idiom-complete') findings.push(...hintGivesAnswer(e, file))
    if (e.type === 'reorder') findings.push(...tilePunctuation(e, file))
    if (e.type === 'listening') findings.push(...listeningKey(e, file, known))
    const words = new Set(germanTextOf(e).flatMap((t) => wordsIn(t.replaceAll(BLANK, ' '))).map(foldWord))
    for (const id of model.to === 'de' ? e.items : []) {
      const item = items.get(id)
      if (item !== undefined && !occurs(item, words)) findings.push(error('item-not-in-exercise', file, `exercise ${e.id} names ${id}, but no form of "${item.term}" occurs in its text`, [e.id, id]))
    }
  }
  return findings
}
