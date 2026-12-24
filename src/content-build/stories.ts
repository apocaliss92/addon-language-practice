/** Stories in the build: the reading of a story's words against the course, and the files the hub serves. */
import { CONTENT_SCHEMA_VERSION } from '../shared/content/common.js'
import type { FileStamp } from '../shared/content/lesson.js'
import type { CatalogStories, Story, StoryHeader, StoryIndex, StoryVocabulary } from '../shared/content/story.js'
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

/** Every running word of a story, names and numbers left out; null when its language or its place is not known. */
export function wordsOfStory(model: PairModel, story: Story): readonly StoryWord[] | null {
  const formsOf = formsFor(model.to)
  const place = placeOf(model, story)
  if (formsOf === null || place === null) return null
  const known = KnownWords.upTo(model, formsOf, place.order)
  const own = KnownWords.ofItems(story.chapters.flatMap((c) => c.words), formsOf)
  const names = new Set(story.names.flatMap((name) => [name, `${name}s`]))
  const counts = (token: Token): boolean => !names.has(token.text) && !isNumber(token.text)
  return story.chapters.flatMap((chapter) =>
    [chapter.title, ...chapter.paragraphs.flat().map((s) => s.text)].flatMap((sentence) => {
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

/** The known words grouped by the lesson they come from, and in it by the items they can be. */
function vocabularyOf(words: readonly StoryWord[]): StoryVocabulary[] {
  const lessons = new Map<string, { readonly ref: LessonRef; readonly groups: ReadonlyMap<string, number> }>()
  for (const { known } of words) {
    if (known === null) continue
    const id = known.lesson.lesson.id
    const groups = lessons.get(id)?.groups ?? new Map<string, number>()
    const key = known.items.join(' ')
    lessons.set(id, { ref: known.lesson, groups: new Map([...groups, [key, (groups.get(key) ?? 0) + 1]]) })
  }
  return [...lessons.values()]
    .toSorted((a, b) => a.ref.order - b.ref.order)
    .map(({ ref, groups }) => ({ lesson: ref.lesson.id, level: ref.level, words: [...groups].map(([key, n]) => ({ n, items: key === '' ? [] : key.split(' ') })) }))
}

function headerOf(model: PairModel, story: Story): StoryHeader | null {
  const words = wordsOfStory(model, story)
  if (words === null || words.length === 0) return null
  const { id, level, after, title, titleTranslation, summary, chapters } = story
  return { id, level, after, title, titleTranslation, summary, chapters: chapters.map((c) => c.id), words: words.length, vocabulary: vocabularyOf(words) }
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
