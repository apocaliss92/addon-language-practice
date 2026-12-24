import { describe, expect, it } from 'vitest'
import type { CatalogStories, StoryHeader, StoryIndex } from '../../../../shared/content-schema.js'
import { sampleStory } from '../../../../content-build/__tests__/sample-story.js'
import { recogniseCard } from '../../../../shared/id-maps.js'
import { addWords, emptyProgress, type Progress } from '../../../../shared/progress.js'
import { finishLesson } from '../../../../shared/__tests__/fixtures.js'
import { placeInStory, readStoryChapter } from '../../../../shared/story-progress.js'
import { ContentCache } from '../../content-cache.js'
import type { FileStore } from '../../file-store.js'
import { knownShare, minutesOf, percentOf, storyGroups } from '../coverage.js'
import { knownKeyOf, percentArticle } from '../percent-article.js'
import { STORIES_EN } from '../../../i18n/stories-en.js'
import { STORIES_IT } from '../../../i18n/stories-it.js'
import { StoryShelf } from '../fetch.js'
import { firstOf, openingOf, paragraphAt, topsOf, sentencesOf } from '../reader.js'

const NOW = new Date('2026-12-01T10:00:00.000Z')
const base = emptyProgress('it-de', NOW)
const header = (over: Partial<StoryHeader> = {}): StoryHeader => ({
  id: 'der-brief', level: 'A1', title: 'Der Brief', chapters: ['der-brief-a', 'der-brief-b'], words: 100,
  vocabulary: [{ level: 'A1', lessons: { l1: [20, { hund: 40 }], l2: [0, { 'katze kater': 36 }] } }],
  ...over,
})

describe('how much of a story the learner knows', () => {
  it('counts the words of finished lessons, and the words in review on their own', () => {
    expect(knownShare(header(), base)).toBe(0)
    expect(knownShare(header(), finishLesson(base, 'l1', 1, NOW, 'UTC'))).toBeCloseTo(0.6)
    expect(knownShare(header(), addWords(base, [{ id: recogniseCard('kater') }], NOW))).toBeCloseTo(0.36)
  })

  it('never reaches 100% with a new word in it, and takes the levels below the learner as known', () => {
    const placed: Progress = { ...base, level: 'A2' }
    expect(percentOf(knownShare(header(), placed))).toBe(96)
    expect(percentOf(0.999)).toBe(99)
  })

  it('gives a level its pace', () => {
    expect(minutesOf(header())).toBe(2)
    expect(minutesOf(header({ words: 5 }))).toBe(1)
  })
})

describe('the Italian article before a percentage', () => {
  it('is «lo» before zero, «l\'» before a number said with a vowel, «il» before the others', () => {
    const all = Array.from({ length: 101 }, (_, n) => n)
    expect(all.filter((n) => percentArticle(n) === 'lo')).toEqual([0])
    // uno, otto, undici, ottanta to ottantanove
    expect(all.filter((n) => percentArticle(n) === 'l')).toEqual([1, 8, 11, 80, 81, 82, 83, 84, 85, 86, 87, 88, 89])
    expect(all.filter((n) => percentArticle(n) === 'il')).toHaveLength(101 - 14)
    expect([2, 7, 9, 10, 12, 18, 79, 90, 100].map(percentArticle)).toEqual(Array.from({ length: 9 }, () => 'il'))
  })

  it('has a sentence for each article in every language of the app', () => {
    for (const article of ['il', 'l', 'lo'] as const) {
      expect(STORIES_IT[knownKeyOf(article)]).toContain('{{n}}%')
      expect(STORIES_EN[knownKeyOf(article)]).toBe('You know {{n}}% of the words')
    }
    expect([STORIES_IT[knownKeyOf('il')], STORIES_IT[knownKeyOf('l')], STORIES_IT[knownKeyOf('lo')]]).toEqual(['Conosci il {{n}}% delle parole', "Conosci l'{{n}}% delle parole", 'Conosci lo {{n}}% delle parole'])
  })
})

describe('the order of the stories', () => {
  const easy = header({ id: 'easy' })
  const hard = header({ id: 'hard', vocabulary: [{ level: 'A1', lessons: { l9: [90, {}] } }] })
  const higher = header({ id: 'higher', level: 'A2', vocabulary: [{ level: 'A2', lessons: { m1: [90, {}] } }] })
  const learner = finishLesson(finishLesson(base, 'l1', 1, NOW, 'UTC'), 'l2', 1, NOW, 'UTC')
  const idsOf = (p: Progress): string[] => storyGroups([hard, easy, higher], p).flatMap((g) => g.entries.map((e) => e.story.id))

  it('puts first what suits the learner, and leaves nothing out', () => {
    expect(idsOf(learner)).toEqual(['easy', 'hard', 'higher'])
    expect(idsOf(base)).toHaveLength(3)
  })

  it('a level that suits stands before an easier one', () => {
    expect(idsOf({ ...learner, completed: { ...learner.completed, ...finishLesson(base, 'm1', 1, NOW, 'UTC').completed } })[0]).toBe('higher')
  })

  it('what is begun stands first, what is read last, each with its mark', () => {
    const begun = placeInStory(learner, 'hard', { chapter: 'der-brief-a', paragraph: 1 }, NOW)
    const read = readStoryChapter(readStoryChapter(begun, 'easy', 'der-brief-a', 'der-brief-b', NOW), 'easy', 'der-brief-b', null, NOW)
    const [first] = storyGroups([easy, hard], read)
    expect(first?.entries.map((e) => [e.story.id, e.state])).toEqual([['hard', 'started'], ['easy', 'read']])
  })
})

describe('the place in the reader', () => {
  const sample = sampleStory()
  const one = sample.chapters[0]
  if (one === undefined) throw new Error('the sample story has a chapter')
  const story = { ...sample, chapters: [one, { ...one, id: 'der-lange-tag-abend' }] }
  const at = (chapter: string, paragraph: number, read: string[] = []) => ({ read, chapter, paragraph, at: NOW.toISOString() })

  it('opens where the learner stopped, and at the beginning otherwise', () => {
    expect(openingOf(story, undefined)).toEqual({ chapter: 0, paragraph: 0 })
    expect(openingOf(story, at('der-lange-tag-abend', 2))).toEqual({ chapter: 1, paragraph: 2 })
    expect(openingOf(story, at('der-lange-tag-abend', 500))).toEqual({ chapter: 1, paragraph: 9 })
    expect(openingOf(story, at('gone', 2, ['der-lange-tag-morgen']))).toEqual({ chapter: 1, paragraph: 0 })
    expect(openingOf(story, at('der-lange-tag-abend', 0, story.chapters.map((c) => c.id)))).toEqual({ chapter: 0, paragraph: 0 })
  })

  it('reads aloud from the paragraph in view, sentence by sentence', () => {
    const sentences = sentencesOf(one)
    expect(sentences.slice(0, 3).map((s) => [s.paragraph, s.sentence])).toEqual([[0, 0], [0, 1], [1, 0]])
    expect(firstOf(sentences, 1)).toBe(2)
    expect(firstOf(sentences, 99)).toBe(0)
  })

  it('knows the paragraph at the top of the screen', () => {
    const tops = new Map([[0, 0], [1, 120], [2, 300]])
    expect(paragraphAt(tops, 0)).toBe(0)
    expect(paragraphAt(tops, 299)).toBe(1)
    expect(paragraphAt(new Map(), 50)).toBe(0)
  })
})

describe('the stories on the phone', () => {
  const story = sampleStory()
  const stamp = (hash: string): { bytes: number; hash: string } => ({ bytes: 1, hash: hash.repeat(16) })
  const file = { id: story.id, after: story.after, level: story.level, ...stamp('b') }
  const listed: CatalogStories = { pair: 'it-de', index: stamp('a'), files: [file] }
  const index: StoryIndex = { schemaVersion: 2, pair: 'it-de', stories: [header()] }
  const memory = (): FileStore & { readonly names: Map<string, string> } => {
    const names = new Map<string, string>()
    return { names, has: async (n) => names.has(n), read: async (n) => names.get(n) ?? null, write: async (n, t) => void names.set(n, t), remove: async (n) => void names.delete(n), list: async () => [...names.keys()] }
  }
  const offline = { storyIndex: async (): Promise<never> => Promise.reject(new Error('offline')), story: async (): Promise<never> => Promise.reject(new Error('offline')) }

  it('open again with no network once they were read', async () => {
    const files = memory()
    const online = new StoryShelf({ storyIndex: async () => index, story: async () => story }, new ContentCache(files))
    await online.index(listed)
    await online.story('it-de', file)
    const later = new StoryShelf(offline, new ContentCache(files))
    expect((await later.index(listed)).stories).toHaveLength(1)
    expect((await later.story('it-de', file)).title).toBe(story.title)
  })

  it('are taken away with their unit, and brought back though they are still in memory', async () => {
    const files = memory()
    const shelf = new StoryShelf({ storyIndex: async () => index, story: async () => story }, new ContentCache(files))
    await shelf.bring('it-de', file)
    await shelf.forget(file)
    expect([...files.names.keys()]).toEqual([])
    await shelf.bring('it-de', file)
    expect([...files.names.keys()]).toEqual([`story-${file.hash}.json`])
  })

  it('a new catalog keeps the stories it still lists and drops the others', async () => {
    const files = memory()
    const cache = new ContentCache(files)
    await cache.write('story', file.hash, '{}')
    await cache.write('story', 'c'.repeat(16), '{}')
    await cache.prune(new Set([file.hash]))
    expect([...files.names.keys()]).toEqual([`story-${file.hash}.json`])
  })

  it('without a file system a failure is a failure', async () => {
    await expect(new StoryShelf(offline, null).index(listed)).rejects.toThrow('offline')
  })
})

describe('where the paragraphs begin', () => {
  it('follows from the heights, also when one grows, and stops where a height is missing', () => {
    expect([...topsOf(new Map([[0, 100], [1, 50]]), 16)]).toEqual([[0, 0], [1, 116], [2, 182]])
    expect(topsOf(new Map([[0, 180], [1, 50]]), 16).get(1)).toBe(196)
    expect([...topsOf(new Map([[1, 50]]), 16)]).toEqual([[0, 0]])
  })
})
