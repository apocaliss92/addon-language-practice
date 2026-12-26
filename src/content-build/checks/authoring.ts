/**
 * Authoring checks: mistakes an independent reader of a unit had to correct by hand. A lesson practises each
 * item it introduces, a hint is not the answer, an exercise shows the items it names, a tile carries no final
 * punctuation, a listening key agrees with the translation the course already gives of the spoken text, and a
 * question is translated by a question.
 */
import { normalizeAnswer } from '../../shared/answer-check.js'
import { BLANK, type Exercise } from '../../shared/content/exercise.js'
import { isVerb, type Item, type Verb } from '../../shared/content/item.js'
import type { Lesson } from '../../shared/content/lesson.js'
import { error, warning, type Finding } from '../findings.js'
import { germanForms, germanMoodForms } from '../german/forms.js'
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
    // and its preterite in one word at the end of a subordinate clause: "zog ein" is "einzog" after als
    const [stem, prefix] = (item.preterite ?? '').split(' ')
    if (item.separable === true && stem !== undefined && prefix !== undefined) forms.push(prefix + stem)
    // and its infinitive with zu between the prefix and the base: "aufzustehen". The stored preterite names the prefix; without one every cut is tried
    const cuts = prefix !== undefined && item.term.startsWith(prefix) ? [prefix.length] : Array.from({ length: Math.max(0, item.term.length - 5) }, (_, i) => i + 2)
    if (item.separable === true) forms.push(...cuts.map((k) => `${item.term.slice(0, k)}zu${item.term.slice(k)}`))
  }
  if (item.kind === 'word' && item.pos === 'adjective') forms.push(...[item.comparative, item.superlative].filter((f): f is string => f !== undefined))
  return forms
}

/** What an exercise practises in the learned language: its text and its right answer. The wrong options of a choice are not practised. */
export function germanTextOf(e: Exercise): readonly string[] {
  switch (e.type) {
    case 'choice': return [e.prompt, e.options[e.answer] ?? '']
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

const REFLEXIVE: ReadonlySet<string> = new Set(['sich', 'mich', 'mir', 'dich', 'dir', 'uns', 'euch'])

/** The verbs of fixed phrases (in Kraft treten) that no lesson teaches as words of their own. A new one is added here. */
const PHRASE_VERBS: readonly Verb[] = [
  { kind: 'word', pos: 'verb', id: 'phrase-ergreifen', term: 'ergreifen', meaning: 'prendere', level: 'B2', auxiliary: 'hat', participle: 'ergriffen', preterite: 'ergriff', examples: [] },
  { kind: 'word', pos: 'verb', id: 'phrase-treten', term: 'treten', meaning: 'entrare', level: 'B2', auxiliary: 'ist', participle: 'getreten', preterite: 'trat', present: { du: 'trittst', er: 'tritt' }, examples: [] },
]

/** Every form of the verbs a fixed phrase can end in, by infinitive, in lower case with their umlauts. */
function phraseVerbForms(items: Iterable<Item>): ReadonlyMap<string, ReadonlySet<string>> {
  const out = new Map<string, ReadonlySet<string>>()
  for (const verb of [...PHRASE_VERBS, ...[...items].filter(isVerb).filter((v) => v.separable !== true)]) {
    out.set(verb.term, new Set([...(out.get(verb.term) ?? []), ...germanForms(verb).map((f) => f.text)]))
  }
  return out
}

/**
 * `words` are folded, `written` are the same words in lower case with their umlauts: the Konjunktiv is compared as
 * written, because folded `stünde` is `Stunde`.
 */
function occurs(item: Item, words: ReadonlySet<string>, written: ReadonlySet<string>, phraseVerbs: ReadonlyMap<string, ReadonlySet<string>>): boolean {
  const verb = item.kind === 'word' && item.pos === 'verb'
  const parts = (term: string): readonly string[] => wordsIn(term).map(foldWord)
  if (item.kind === 'phrase') {
    // a phrase cited with "sich" is conjugated in a sentence: the pronoun follows the person (ich mache mir Sorgen) and the last word is its verb
    const cited = parts(item.term)
    const reflexive = cited[0] === 'sich'
    // the last word of "eine Entscheidung treffen" is conjugated too, wherever it stands: er trifft heute eine Entscheidung
    const conjugated = [...(phraseVerbs.get(wordsIn(item.term).at(-1) ?? '') ?? [])].some((form) => written.has(form))
    return cited.every((p, k) => {
      const last = k === cited.length - 1
      return (last && conjugated) || [...words].some((w) => (reflexive && k === 0 ? REFLEXIVE.has(w) : formMatches(w, p, reflexive && last)))
    })
  }
  if (formsOf(item).some((form) => parts(form).every((p) => [...words].some((w) => formMatches(w, p, verb))))) return true
  return isVerb(item) && germanMoodForms(item).some((form) => written.has(form.text) && (form.prefix === undefined || written.has(form.prefix)))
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

/** The Italian the course already gives for a German text, from items and their examples, intros, translations, matches and pronunciation. */
export function translationsOf(model: PairModel): ReadonlyMap<string, readonly string[]> {
  const out = new Map<string, string[]>()
  const add = (german: string, known: string): void => {
    const key = normalizeAnswer(german)
    out.set(key, [...(out.get(key) ?? []), known])
  }
  for (const { lesson } of lessonsOf(model)) {
    for (const ex of lesson.intro.examples) add(ex.text, ex.translation)
    for (const item of lesson.items) {
      add(item.term, item.meaning)
      for (const ex of item.examples) add(ex.text, ex.translation)
    }
    for (const e of lesson.exercises) {
      if (e.type === 'translate') add(e.full, e.prompt)
      else if (e.type === 'reorder') add(e.answer.join(' '), e.prompt)
      else if (e.type === 'pronunciation') add(e.phrase, e.meaning)
      else if (e.type === 'match') for (const p of e.pairs) add(p.left, p.right)
    }
  }
  return out
}

const contentWords = (text: string): ReadonlySet<string> => new Set(wordsIn(text).map((w) => w.toLowerCase()).filter((w) => !STOP.has(w)))

/** How close two texts are, 0 to 1: the share of their words they have in common. */
function closeness(a: string, b: string): number {
  const [x, y] = [contentWords(a), contentWords(b)]
  const shared = [...x].filter((w) => y.has(w)).length
  return shared === 0 ? 0 : shared / (x.size + y.size - shared)
}

/** Written in digits, a sum included (10 + 2 = 12). */
const isNumber = (text: string): boolean => /\d/.test(text) && !/\p{L}/u.test(text)

/**
 * (e) the right option of a listening exercise is the one closest to the known translation of the spoken text.
 * Options written in digits are compared with the digits the course gives (a match of zwei and 2); a number the
 * course gives only in words cannot be judged here.
 */
function listeningKey(e: Extract<Exercise, { type: 'listening' }>, file: string, known: ReadonlyMap<string, readonly string[]>): Finding[] {
  const right = e.options[e.answer]
  if (right === undefined) return []
  const translations = (known.get(normalizeAnswer(e.spoken)) ?? []).filter((t) => !isNumber(right) || isNumber(t))
  if (translations.length === 0) return []
  const score = (option: string): number => Math.max(...translations.map((t) => closeness(option, t)))
  const best = Math.max(...e.options.map(score))
  return score(right) > 0 && score(right) === best ? [] : [warning('listening-key-unrelated', file, `"${e.spoken}" is translated "${translations.join('" / "')}" elsewhere, but the right option is "${right}"`, [e.id])]
}

/** (f) a question is translated by a question: the prompt and the shown sentence end alike. */
function questionMark(e: Extract<Exercise, { type: 'translate' }>, file: string): Finding[] {
  const asks = (text: string): boolean => text.replace(/\([^()]*\)\s*$/, '').trim().endsWith('?')
  return asks(e.prompt) === asks(e.full) ? [] : [error('translate-question-mark', file, `"${e.prompt}" and "${e.full}" are not both questions`, [e.id])]
}

export function checkAuthoring(model: PairModel): Finding[] {
  const findings: Finding[] = []
  const known = translationsOf(model)
  const items = new Map(itemsOf(model).map((r) => [r.item.id, r.item]))
  const phraseVerbs = model.to === 'de' ? phraseVerbForms(items.values()) : new Map<string, ReadonlySet<string>>()
  for (const { lesson, file } of lessonsOf(model)) findings.push(...unpractised(lesson, file))
  for (const { exercise: e, file } of exercisesOf(model)) {
    if (e.type === 'fill' || e.type === 'idiom-complete') findings.push(...hintGivesAnswer(e, file))
    if (e.type === 'reorder') findings.push(...tilePunctuation(e, file))
    if (e.type === 'translate') findings.push(...questionMark(e, file))
    if (e.type === 'listening') findings.push(...listeningKey(e, file, known))
    const tokens = germanTextOf(e).flatMap((t) => wordsIn(t.replaceAll(BLANK, ' ')))
    const words = new Set(tokens.map(foldWord))
    const written = new Set(tokens.map((w) => w.toLowerCase()))
    for (const id of model.to === 'de' ? e.items : []) {
      const item = items.get(id)
      if (item !== undefined && !occurs(item, words, written, phraseVerbs)) findings.push(error('item-not-in-exercise', file, `exercise ${e.id} names ${id}, but no form of "${item.term}" occurs in its text`, [e.id, id]))
    }
  }
  return findings
}
