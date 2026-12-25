/**
 * The questions of a study reminder: for a few of the words that are due, the word and three meanings, one of
 * them right. A pure function of the course, the learner's progress and the key of the reminder, so the same
 * reminder always asks the same thing.
 *
 * A wrong meaning is another word's, refused when the course itself shows it could be right: a meaning the two words
 * share, a meaning of one in a note of the other, or one word named in the meaning of the other, both ways. A near
 * meaning that no text of the two words shows is not found here. A word that does not get two wrong meanings is not
 * asked at all: the next due word takes its place.
 */
import type { LessonItem, Level, LevelContent, Topic } from '../shared/content-schema.js'
import { levelIndex } from '../shared/content/common.js'
import { isLiveWord, wordOfCard } from '../shared/dictionary/review-words.js'
import { recogniseCard } from '../shared/id-maps.js'
import { profileOf, shownTerm } from '../shared/languages/index.js'
import { dayKey, dueWordIds, type Progress } from '../shared/progress.js'
import { sentenceAnsweredOn } from '../shared/notification-review.js'
import { meaningOf } from '../shared/sentences/meaning.js'
import { makesSentences, NOTIFICATION_OPTIONS, sentenceCards, type SentenceCard } from '../shared/sentences/sentence-cards.js'
import { seedOf, shuffledOrder } from '../shared/shuffle.js'

/** The bounds of an answer block (the notification centre refuses a longer text). */
export const MAX_CHOICE_TEXT = 60
export const MAX_SUBJECT_TEXT = 200
export const MAX_REVEAL_TEXT = 200
/** A word is asked with its right meaning and this many wrong ones. */
const WRONG_MEANINGS = 2
const CHOICE_IDS = ['a', 'b', 'c', 'd'] as const
const RECOGNISE = ':recognise'

export type QuizStepKind = 'word' | 'sentence'

export interface QuizChoice {
  readonly id: string
  readonly text: string
}

export interface QuizStep {
  /** `s1`, `s2`…: its id in the notification. */
  readonly step: string
  readonly kind: QuizStepKind
  /** The review card of a word; for a sentence, the sentence card the app records the answer under. */
  readonly cardId: string
  /** The lesson a sentence comes from (its run is part of the day's marker). */
  readonly lessonId?: string
  /** The word as written on a card, or the sentence with its gap. */
  readonly subject: string
  readonly choices: readonly QuizChoice[]
  /** The id of the right choice. */
  readonly correct: string
  /** Shown after the answer. */
  readonly reveal?: string
}

export interface QuizInput {
  /** The levels of the pair that fired. */
  readonly modules: readonly LevelContent[]
  readonly progress: Progress
  readonly now: Date
  /** The key of the reminder: the seed of every order here. */
  readonly occurrenceKey: string
  /** How many questions the learner wants (`guessWordsOf`). */
  readonly count: number
}

interface Taught {
  readonly item: LessonItem
  readonly topic: Topic
  /** The item as written on a card. */
  readonly shown: string
  /** Its meaning with every note the course writes there: what a wrong choice is checked against. */
  readonly meaning: string
  /** Its meaning as a choice shows it. */
  readonly text: string
}

/** What is asked about: a word of the course, or one the learner took from the dictionary. */
interface Asked {
  readonly cardId: string
  readonly term: string
  readonly subject: string
  readonly right: string
  /** Its meaning with the notes. */
  readonly meaning: string
  /** `noun`, `verb`…, or `phrase`: wrong meanings come from words of the same class. Null when nobody said. */
  readonly wordClass: string | null
  readonly topic: Topic | null
  readonly level: Level | null
}

const ARTICLE = /^(?:il|lo|la|i|gli|le|un|uno|una|the|an|a|to|der|die|das|ein|eine|de|het|een)\s+|^(?:l|un)['’]\s*/

/** The separate meanings a text gives, as they are compared: without brackets, lower case, without a leading article. */
export function meaningParts(meaning: string): readonly string[] {
  return meaning
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .split(/[,;/:]/)
    .map((part) => part.trim().toLowerCase().replace(/\s+/g, ' ').replace(ARTICLE, '').trim())
    .filter((part) => part !== '')
}

/** A text shorter than this is in many notes by chance (`di`, `con`). */
const MIN_IN_NOTE = 4

/** What the notes in brackets say, as they are compared: `rete (anche Internet)` gives `anche internet`. */
function noteTexts(meaning: string): readonly string[] {
  return [...meaning.matchAll(/\(([^)]*)\)/g)].map(([, note = '']) => ` ${note.toLowerCase().replace(/[^\p{L}]+/gu, ' ').trim()} `)
}

/** Whether a note holds one of the meanings, as whole words. */
const noted = (notes: readonly string[], parts: readonly string[]): boolean => parts.some((part) => part.length >= MIN_IN_NOTE && notes.some((note) => note.includes(` ${part} `)))

const overlaps = (a: readonly string[], b: readonly string[]): boolean => a.some((x) => b.some((y) => x === y || x.includes(y) || y.includes(x)))

/** From this length on, a term is found in a meaning in its inflected forms too (`Haare`, `nächsten`), and not by chance (`da`, `in`). */
const MIN_INFLECTED = 4
/** The longest ending an inflected form adds. */
const MAX_ENDING = 3

/** Whether a text writes the term, as it is or with an ending. German capitals count: `Film` is not in `film`. */
function namesTerm(text: string, term: string): boolean {
  const word = term.replace(/^sich /, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const ending = term.length < MIN_INFLECTED ? '' : `\\p{L}{0,${MAX_ENDING}}`
  return new RegExp(`(?<!\\p{L})${word}${ending}(?!\\p{L})`, 'u').test(text)
}

/**
 * A meaning without its notes that write the term itself: `autore (una donna: «die Autorin»)` would give the answer
 * away. The meaning comes first and always stays, so a word that is the same in both languages keeps it.
 */
function withoutOwnTerm(meaning: string, term: string): string {
  const [first = '', ...notes] = meaning.replace(/ ?\([^)]*\)/g, (note) => (namesTerm(note, term) ? '' : note)).split(/;\s*/)
  const colon = first.indexOf(': ')
  const own = colon > 0 && namesTerm(first.slice(0, colon), term) ? first.slice(colon + 2) : first
  return [own, ...notes.filter((note) => !namesTerm(note, term))].join('; ').trim() || meaning
}

const classOf = (item: LessonItem): string => (item.kind === 'word' ? item.pos : item.kind)

/** Every item of the pair once, with the topic of the first lesson that teaches it. */
function taughtIn(modules: readonly LevelContent[]): readonly Taught[] {
  const [first] = modules
  if (first === undefined) return []
  const profile = profileOf(first.to)
  const seen = new Map<string, Taught>()
  for (const module of modules) {
    for (const unit of module.units) {
      for (const lesson of unit.lessons) {
        for (const item of lesson.items) {
          if (seen.has(item.id)) continue
          const shown = shownTerm(profile, item)
          const meaning = meaningOf(item, shown)
          seen.set(item.id, { item, topic: lesson.topic, shown, meaning, text: withoutOwnTerm(meaning, item.term) })
        }
      }
    }
  }
  return [...seen.values()]
}

function askedOf(cardId: string, taught: ReadonlyMap<string, Taught>, progress: Progress): Asked | null {
  if (!cardId.endsWith(RECOGNISE)) return null
  const wordId = wordOfCard(cardId)
  if (wordId !== null) {
    const word = progress.words[wordId]
    if (word === undefined || !isLiveWord(word)) return null
    return { cardId, term: word.term, subject: word.term, right: word.meaning, meaning: word.meaning, wordClass: word.pos ?? null, topic: null, level: null }
  }
  const found = taught.get(cardId.slice(0, -RECOGNISE.length))
  if (found === undefined) return null
  return { cardId, term: found.item.term, subject: found.shown, right: found.text, meaning: found.meaning, wordClass: classOf(found.item), topic: found.topic, level: found.item.level }
}

/** Every meaning that would be right for a term: of each item written the same, and of the learner's own dictionary word. */
function acceptedParts(asked: Asked, taught: readonly Taught[], progress: Progress): readonly string[] {
  const same = taught.filter((t) => t.item.term === asked.term).flatMap((t) => [...meaningParts(t.item.meaning), ...meaningParts(t.meaning)])
  const own = Object.values(progress.words).flatMap((word) => (isLiveWord(word) && word.term.toLowerCase() === asked.term.toLowerCase() ? meaningParts(word.meaning) : []))
  return [...new Set([...meaningParts(asked.right), ...same, ...own])]
}

/** Whether a meaning names a word of the learned language. A short one is in any text by chance. */
const names = (meaning: string, term: string): boolean => term.length >= MIN_INFLECTED && namesTerm(meaning, term)

/** Two meanings that nothing in the course shows to be right for the word, or null when there are not two. */
function wrongMeanings(asked: Asked, taught: readonly Taught[], progress: Progress, seed: string): readonly string[] | null {
  if (asked.wordClass === null) return null
  const accepted = acceptedParts(asked, taught, progress)
  if (accepted.length === 0) return null
  const askedNotes = noteTexts(asked.meaning)
  const limit = levelIndex(progress.level ?? asked.level ?? 'A1')
  // Another lesson topic first (a word of the same topic is more often a near meaning), then the words the learner has met.
  const rank = (t: Taught): number => (t.topic === asked.topic ? 2 : 0) + (progress.cards[recogniseCard(t.item.id)] === undefined ? 1 : 0)
  const candidates = taught
    .filter((t) => classOf(t.item) === asked.wordClass && t.item.term !== asked.term && !names(t.meaning, asked.term) && !names(asked.meaning, t.item.term) && levelIndex(t.item.level) <= limit && t.text.length <= MAX_CHOICE_TEXT)
    .map((t) => ({ taught: t, rank: rank(t), order: seedOf(`${seed}|${t.item.id}`) }))
    .toSorted((a, b) => a.rank - b.rank || a.order - b.order || a.taught.item.id.localeCompare(b.taught.item.id))
  const chosen: string[] = []
  const taken: string[] = [...accepted]
  for (const { taught: candidate } of candidates) {
    const parts = [...meaningParts(candidate.text), ...meaningParts(candidate.meaning)]
    if (parts.length === 0 || overlaps(parts, taken) || noted(askedNotes, parts) || noted(noteTexts(candidate.meaning), accepted)) continue
    chosen.push(candidate.text)
    taken.push(...parts)
    if (chosen.length === WRONG_MEANINGS) return chosen
  }
  return null
}

function wordStep(asked: Asked, taught: readonly Taught[], progress: Progress, step: string, key: string): QuizStep | null {
  if (asked.right.length > MAX_CHOICE_TEXT || asked.subject.length > MAX_SUBJECT_TEXT) return null
  const wrong = wrongMeanings(asked, taught, progress, `${key}|${asked.cardId}`)
  if (wrong === null) return null
  const texts = [asked.right, ...wrong]
  const choices = shuffledOrder(texts.length, `${key}:${step}`).map((from, at) => ({ id: CHOICE_IDS[at] ?? 'a', text: texts[from] ?? asked.right }))
  const correct = choices.find((choice) => choice.text === asked.right)?.id
  return correct === undefined ? null : { step, kind: 'word', cardId: asked.cardId, subject: asked.subject, choices, correct }
}

function sentenceStep(input: QuizInput, step: string): QuizStep | null {
  const { modules, progress, now, occurrenceKey } = input
  if (!progress.activities.includes('sentences') || !makesSentences(modules[0]?.to ?? null)) return null
  const day = dayKey(now, progress.reminder.timeZone)
  const fits = (card: SentenceCard): boolean =>
    card.sentence.length <= MAX_SUBJECT_TEXT &&
    card.explanation.length <= MAX_REVEAL_TEXT &&
    card.options.length === NOTIFICATION_OPTIONS &&
    card.options.includes(card.answer) &&
    !sentenceAnsweredOn(progress, day, card.id)
  const cards = sentenceCards({ modules, accepts: (itemId) => progress.cards[recogniseCard(itemId)] !== undefined, options: NOTIFICATION_OPTIONS }).filter(fits)
  const card = cards[shuffledOrder(cards.length, `${occurrenceKey}:sentence`)[0] ?? 0]
  if (card === undefined) return null
  // The options stay in the order the card has everywhere: it is the same card the app shows.
  const choices = card.options.map((text, at) => ({ id: CHOICE_IDS[at] ?? 'a', text }))
  const correct = choices.find((choice) => choice.text === card.answer)?.id
  if (correct === undefined) return null
  return { step, kind: 'sentence', cardId: card.id, lessonId: card.lessonId, subject: card.sentence, choices, correct, reveal: card.explanation }
}

/**
 * The questions of one reminder, `s1`…: as many as the learner asked for and never more than the due words that
 * can be asked. With two or more, and for a learner who does sentences, the last one is a sentence of the course
 * with its preposition taken out. Empty when the learner wants none or nothing can be asked: the reminder is then plain.
 */
export function quizSteps(input: QuizInput): readonly QuizStep[] {
  const { modules, progress, now, occurrenceKey } = input
  const count = Math.max(0, Math.trunc(input.count))
  if (count === 0) return []
  const taught = taughtIn(modules)
  const byId = new Map(taught.map((t) => [t.item.id, t]))
  const due = dueWordIds(progress, now)
  const order = shuffledOrder(due.length, occurrenceKey)
  const words: QuizStep[] = []
  for (const at of order) {
    if (words.length === count) break
    const asked = askedOf(due[at] ?? '', byId, progress)
    const step = asked === null ? null : wordStep(asked, taught, progress, `s${words.length + 1}`, occurrenceKey)
    if (step !== null) words.push(step)
  }
  if (words.length < 2) return words
  const sentence = sentenceStep(input, `s${words.length}`)
  return sentence === null ? words : [...words.slice(0, -1), sentence]
}
