/** Stories in the build: the reading of a story's words against the course, and the files the hub serves. */
import { CONTENT_SCHEMA_VERSION } from '../shared/content/common.js'
import type { FileStamp } from '../shared/content/lesson.js'
import type { CatalogStories, Story, StoryChapter, StoryHeader, StoryIndex, StoryLessonWords, StoryVocabulary } from '../shared/content/story.js'
import { KnownWords, formsFor, isNumber, tokensOf, type Source, type Token } from './known-words.js'
import { lessonsOf, type LessonRef, type PairModel } from './model.js'

export interface StoryWord {
  readonly token: string
  readonly chapter: string
  readonly sentence: string
  /** Where the course teaches it; null for a word it does not. */
  readonly known: Source | null
  /** The new word of the story it is a form of; null when it is not one. */
  readonly own: string | null
}

/** The last lesson of the unit a story is placed after. */
export function placeOf(model: PairModel, story: Story): LessonRef | null {
  return lessonsOf(model).filter((l) => l.unit.id === story.after).at(-1) ?? null
}

/** What is read of a chapter: its title and its sentences, and before the first chapter the title of the story. */
const textsOf = (story: Story, chapter: StoryChapter, at: number): readonly string[] => [...(at === 0 ? [story.title] : []), chapter.title, ...chapter.paragraphs.flat().map((s) => s.text)]

/** Every text of a story a learner reads, in order. */
export const textsOfStory = (story: Story): readonly string[] => story.chapters.flatMap((chapter, at) => textsOf(story, chapter, at))

/** Every running word of a story, names and numbers left out; null when its language or its place is not known. */
export function wordsOfStory(model: PairModel, story: Story): readonly StoryWord[] | null {
  const formsOf = formsFor(model.to)
  const place = placeOf(model, story)
  if (formsOf === null || place === null) return null
  const known = KnownWords.upTo(model, formsOf, place.order)
  const own = KnownWords.ofItems(story.chapters.flatMap((c) => c.words), formsOf)
  const names = new Set(story.names.flatMap(({ name }) => [name, `${name}s`]))
  const counts = (token: Token): boolean => !names.has(token.text) && !isNumber(token.text)
  return story.chapters.flatMap((chapter, at) =>
    textsOf(story, chapter, at).flatMap((sentence) => {
      const tokens = tokensOf(sentence)
      const inSentence = new Set(tokens.map((t) => t.text))
      return tokens.filter(counts).map((token) => ({
        token: token.text,
        chapter: chapter.id,
        sentence,
        known: known.find(token, inSentence),
        own: own(token, inSentence)?.id ?? null,
      }))
    }),
  )
}

/** The known words by the level and the lesson they come from, and in the lesson by the items they can be. */
function vocabularyOf(words: readonly StoryWord[]): StoryVocabulary[] {
  const lessons = new Map<string, { readonly ref: LessonRef; readonly plain: number; readonly items: ReadonlyMap<string, number> }>()
  for (const { known } of words) {
    if (known === null) continue
    const id = known.lesson.lesson.id
    const { plain, items } = lessons.get(id) ?? { plain: 0, items: new Map<string, number>() }
    const key = known.items.join(' ')
    lessons.set(id, key === '' ? { ref: known.lesson, plain: plain + 1, items } : { ref: known.lesson, plain, items: new Map([...items, [key, (items.get(key) ?? 0) + 1]]) })
  }
  const ordered = [...lessons.values()].toSorted((a, b) => a.ref.order - b.ref.order)
  return [...new Set(ordered.map((l) => l.ref.level))].map((level) => ({
    level,
    lessons: Object.fromEntries(ordered.filter((l) => l.ref.level === level).map((l): [string, StoryLessonWords] => [l.ref.lesson.id, [l.plain, Object.fromEntries(l.items)]])),
  }))
}

function headerOf(model: PairModel, story: Story): StoryHeader | null {
  const words = wordsOfStory(model, story)
  if (words === null || words.length === 0) return null
  const { id, level, title, chapters } = story
  return { id, level, title, chapters: chapters.map((c) => c.id), words: words.length, vocabulary: vocabularyOf(words) }
}

export interface BuiltStories {
  readonly files: readonly { readonly path: string; readonly content: string }[]
  readonly catalog: CatalogStories
}

/** The story files and their index; null for a pair without stories. */
export function builtStories(model: PairModel, stampOf: (content: string) => FileStamp): BuiltStories | null {
  const stories = model.stories.flatMap(({ story }) => {
    const header = headerOf(model, story)
    return header === null ? [] : [{ story, header, content: JSON.stringify(story) }]
  })
  if (stories.length === 0) return null
  const index: StoryIndex = { schemaVersion: CONTENT_SCHEMA_VERSION, pair: model.pair, stories: stories.map((s) => s.header) }
  const indexContent = JSON.stringify(index)
  return {
    files: [
      ...stories.map(({ story, content }) => ({ path: `${model.pair}/stories/${story.id}.json`, content })),
      { path: `${model.pair}/stories/index.json`, content: indexContent },
    ],
    catalog: {
      pair: model.pair,
      index: stampOf(indexContent),
      files: stories.map(({ story, content }) => ({ id: story.id, after: story.after, level: story.level, ...stampOf(content) })),
    },
  }
}
