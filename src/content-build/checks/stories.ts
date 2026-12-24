/**
 * Stories: placed after a unit that exists, written with the words taught up to it. A word that is neither
 * taught nor listed as one of the story's new words is an error, and so are too many new words.
 */
import { levelIndex } from '../../shared/content/common.js'
import type { LessonItem } from '../../shared/content/item.js'
import type { StoryChapter } from '../../shared/content/story.js'
import { wordIdMatches } from '../../shared/content/id-format.js'
import { profileOf } from '../../shared/languages/index.js'
import { error, type Finding } from '../findings.js'
import { formsFor, nameRulesFor, tokensOf } from '../known-words.js'
import type { PairModel, StoryRef } from '../model.js'
import { placeOf, textsOfStory, wordsOfStory } from '../stories.js'
import { checkItem } from './items.js'

/** A story is read, not typed: two short main clauses may stand in one sentence, so it takes a little more than an exercise. */
const STORY_EXTRA_WORDS = 3
/** One tap of the voice may hold a short exchange (`„Danke! Komm bitte!“`); the limit counts each sentence in it. */
const SENTENCE_END = /(?<=[.!?…][“"]?)\s+/u

/** The share of a story's running words that may be new to the course. */
export const STORY_MAX_NEW = 0.04
export const CHAPTER_MIN_WORDS = 100
export const CHAPTER_MAX_WORDS = 260
export const CHAPTER_MIN_QUESTIONS = 2
export const CHAPTER_MAX_QUESTIONS = 3

function checkPlace(model: PairModel, { file, story }: StoryRef): Finding[] {
  const findings: Finding[] = []
  const place = placeOf(model, story)
  if (story.pair !== model.pair) findings.push(error('story-place', file, `the file says ${story.pair} but sits in ${model.pair}`, [story.id]))
  if (!file.endsWith(`/${story.id}.json`)) findings.push(error('story-file-name', file, `the file name is not the story id ${story.id}`, [story.id]))
  if (formsFor(model.to) === null) findings.push(error('story-language', file, `the build cannot read the words of a story in "${model.to}" yet`, [story.id]))
  if (place === null) findings.push(error('story-after', file, `the unit ${story.after} does not exist`, [story.id]))
  else if (place.level !== story.level) findings.push(error('story-after', file, `the story is ${story.level}, but the unit ${story.after} is ${place.level}`, [story.id]))
  return findings
}

const wordCount = (chapter: StoryChapter): number => chapter.paragraphs.flat().reduce((n, s) => n + tokensOf(s.text).length, 0)

function checkChapter(model: PairModel, { file, story }: StoryRef, chapter: StoryChapter, at: number): Finding[] {
  const findings: Finding[] = []
  const profile = profileOf(model.to)
  const cap = profile.maxWords[story.level] + STORY_EXTRA_WORDS
  const words = wordCount(chapter)
  const says = (code: string, message: string): void => void findings.push(error(code, file, `${chapter.id}: ${message}`, [chapter.id]))
  if (!chapter.id.startsWith(`${story.id}-`)) says('story-chapter-id', `the id must be ${story.id}-<slug>`)
  if (words < CHAPTER_MIN_WORDS || words > CHAPTER_MAX_WORDS) says('story-chapter-length', `the chapter has ${words} words, it takes ${CHAPTER_MIN_WORDS} to ${CHAPTER_MAX_WORDS}`)
  for (const sentence of chapter.paragraphs.flat()) {
    const n = Math.max(0, ...sentence.text.split(SENTENCE_END).map((part) => tokensOf(part).length))
    if (n > cap) says('sentence-length', `a sentence has ${n} words, ${story.level} allows ${cap}: ${sentence.text}`)
  }
  const n = chapter.questions.length
  if (n < CHAPTER_MIN_QUESTIONS || n > CHAPTER_MAX_QUESTIONS) says('story-questions', `the chapter has ${n} questions, it takes ${CHAPTER_MIN_QUESTIONS} or ${CHAPTER_MAX_QUESTIONS}`)
  for (const item of chapter.words) {
    findings.push(...checkItem(item, file, profile))
    if (item.kind === 'word' && !wordIdMatches(item.id, item.term)) says('item-id-format', `the id ${item.id} does not fit "${item.term}"`)
    if (levelIndex(item.level) < levelIndex(story.level)) says('item-level', `the new word ${item.id} is ${item.level}, below the story`)
    // The title of the story is read before the first chapter: a word it brings has it as its example.
    const shown = [...(at === 0 ? [story.title] : []), ...chapter.paragraphs.flat().map((s) => s.text)]
    if (!item.examples.some((e) => shown.includes(e.text))) says('story-word-example', `no example of ${item.id} is a sentence of the chapter`)
  }
  return findings
}

/** The right answers of a story do not sit in one place. */
function checkAnswers({ file, story }: StoryRef): Finding[] {
  const answers = story.chapters.flatMap((c) => c.questions.map((q) => q.answer))
  const most = Math.max(0, ...[0, 1, 2, 3].map((at) => answers.filter((a) => a === at).length))
  return answers.length >= 4 && most / answers.length > 0.5 ? [error('answer-position-story', file, `${most} of ${answers.length} right answers sit at one position`, [story.id])] : []
}

/**
 * A name is left out of the reading, so it must be one: written with a capital, in the story, and used the
 * way its kind is. What is listed as a name only to get past the check is a common word, and reads as one.
 */
function checkNames(model: PairModel, { file, story }: StoryRef): Finding[] {
  const rules = nameRulesFor(model.to)
  if (rules === null) return []
  const findings: Finding[] = []
  const says = (code: string, message: string): void => void findings.push(error(code, file, message, [story.id]))
  const sentences = textsOfStory(story).map((text) => tokensOf(text).map((t) => t.text))
  const seen = new Set<string>()
  for (const { name, kind } of story.names) {
    if (seen.has(name)) says('story-name-twice', `the name "${name}" is listed twice`)
    seen.add(name)
    if (!/^\p{Lu}[\p{L}'’-]*$/u.test(name)) says('story-name-form', `"${name}" is not one word with a capital, it is not a name`)
    /** The words before each time the name is read, nearest first. */
    const before = sentences.flatMap((tokens) => tokens.flatMap((token, at) => (token === name || token === `${name}s` ? [[tokens[at - 1]?.toLowerCase(), tokens[at - 2]?.toLowerCase()]] : [])))
    if (before.length === 0) says('story-name-unused', `the name "${name}" is not in the story`)
    else if (kind === 'person' && before.some(([one]) => one !== undefined && rules.articles.has(one))) says('story-name-person', `"${name}" is read after an article: it is a word, not the name of a person; list it as a new word`)
    else if (kind === 'place' && !before.some(([one, two]) => (one !== undefined && rules.placeWords.has(one)) || (one !== undefined && rules.articles.has(one) && two !== undefined && rules.placeWords.has(two)))) says('story-name-place', `"${name}" is never said to be somewhere (${[...rules.placeWords].slice(0, 3).join(", ")} ...): it does not read as a place`)
  }
  return findings
}

function checkWords(model: PairModel, { file, story }: StoryRef): Finding[] {
  const words = wordsOfStory(model, story)
  if (words === null) return []
  const findings: Finding[] = []
  const said = new Set<string>()
  for (const word of words) {
    if (word.known !== null || word.own !== null || said.has(word.token)) continue
    said.add(word.token)
    findings.push(error('story-word', file, `"${word.token}" is not taught up to ${story.after} and is not one of the new words: ${word.sentence}`, [story.id]))
  }
  const listed: readonly { readonly item: LessonItem; readonly chapter: string }[] = story.chapters.flatMap((c) => c.words.map((item) => ({ item, chapter: c.id })))
  for (const { item, chapter } of listed) {
    const own = words.filter((w) => w.own === item.id)
    if (own.length === 0) findings.push(error('story-word-unused', file, `the new word ${item.id} is not in the story`, [item.id]))
    else if (item.kind === 'word' && own.every((w) => w.known !== null)) findings.push(error('story-word-taught', file, `${item.id} is taught before the story, it is not new`, [item.id]))
    else if (own[0]?.chapter !== chapter) findings.push(error('story-word-chapter', file, `${item.id} is listed under ${chapter} but first read in ${own[0]?.chapter ?? ''}`, [item.id]))
  }
  if (new Set(listed.map((l) => l.item.id)).size !== listed.length) findings.push(error('duplicate-id', file, `a new word of ${story.id} is listed twice`, [story.id]))
  const fresh = words.filter((w) => w.known === null).length
  if (words.length > 0 && fresh / words.length > STORY_MAX_NEW) findings.push(error('story-new-words', file, `${fresh} of ${words.length} words are new, over the ${STORY_MAX_NEW * 100}% a story may bring`, [story.id]))
  return findings
}

export function checkStories(model: PairModel): Finding[] {
  const ids = model.stories.map(({ story }) => story.id)
  const chapters = model.stories.flatMap(({ story }) => story.chapters.map((c) => c.id))
  const repeated = [...ids, ...chapters].filter((id, at, all) => all.indexOf(id) !== at)
  return [
    ...repeated.map((id) => error('duplicate-id', `${model.pair}/stories`, `story or chapter id ${id} is used twice`, [id])),
    ...model.stories.flatMap((ref) => [
      ...checkPlace(model, ref),
      ...ref.story.chapters.flatMap((chapter, at) => checkChapter(model, ref, chapter, at)),
      ...checkAnswers(ref),
      ...checkNames(model, ref),
      ...(model.incomplete ? [] : checkWords(model, ref)),
    ]),
  ]
}
