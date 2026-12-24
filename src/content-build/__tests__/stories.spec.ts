import { describe, expect, it } from 'vitest'
import { buildContent } from '../build.js'
import { updateLock } from '../lock.js'
import { sampleLock, sampleTree } from '../../shared/content/__tests__/sample.js'
import { StoryIndexSchema, StorySchema, type Story, type StoryChapter } from '../../shared/content/story.js'
import { CatalogSchema, type IdsLock } from '../../shared/content/catalog.js'
import { LANGUAGES } from '../../shared/content/common.js'
import { GERMAN_POINT_WORDS } from '../german/forms.js'
import { formsFor } from '../known-words.js'
import { NOW, codes } from './helpers.js'
import { sampleStory } from './sample-story.js'

function buildStory(story: unknown, lock: IdsLock = sampleLock()) {
  const pair = sampleTree().pairs[0]
  if (pair === undefined) throw new Error('sample has a pair')
  return buildContent({ pairs: [{ ...pair, lock: { file: 'it-de/ids.lock.json', json: lock }, stories: [{ file: 'it-de/stories/der-lange-tag.json', json: story }] }] }, NOW)
}

const withChapter = (patch: (c: StoryChapter) => StoryChapter): Story => {
  const story = sampleStory()
  return { ...story, chapters: story.chapters.map((c, i) => (i === 0 ? patch(c) : c)) }
}
const saying = (text: string): Story => withChapter((c) => ({ ...c, paragraphs: [...c.paragraphs, [{ text, translation: 'Traduzione.' }]] }))
const messages = (story: Story): string => buildStory(story).findings.filter((f) => f.code === 'story-word').map((f) => f.message).join('\n')

describe('stories in the content build', () => {
  it('builds a valid story, its index and its place in the catalog', () => {
    const built = buildStory(sampleStory())
    expect(codes(built.findings)).toEqual([])
    const file = built.files.find((f) => f.path === 'it-de/stories/der-lange-tag.json')
    expect(StorySchema.parse(JSON.parse(file?.content ?? 'null')).id).toBe('der-lange-tag')
    const index = StoryIndexSchema.parse(JSON.parse(built.files.find((f) => f.path === 'it-de/stories/index.json')?.content ?? 'null'))
    expect(index.stories[0]).toMatchObject({ id: 'der-lange-tag', after: 'tiere', chapters: ['der-lange-tag-morgen'] })
    expect(built.catalog.stories[0]?.files.map((f) => f.id)).toEqual(['der-lange-tag'])
  })

  it('counts every running word but the names, each under the lesson that teaches it', () => {
    const index = StoryIndexSchema.parse(JSON.parse(buildStory(sampleStory()).files.find((f) => f.path === 'it-de/stories/index.json')?.content ?? 'null'))
    const header = index.stories[0]
    const known = header?.vocabulary.flatMap((v) => v.words).reduce((n, w) => n + w.n, 0) ?? 0
    expect(header?.vocabulary.map((v) => v.lesson)).toEqual(['hund-und-katze'])
    expect(header?.vocabulary[0]?.words.some((w) => w.items.includes('hund'))).toBe(true)
    // one new word, read twice
    expect((header?.words ?? 0) - known).toBe(2)
  })

  it('refuses a word that is neither taught nor listed, and names it', () => {
    expect(messages(saying('Der Elefant schläft.'))).toContain('"Elefant"')
  })

  it('takes the forms of a taught word, and nothing that only begins like one', () => {
    expect(messages(saying('Die Hunde stehen früh auf.'))).toBe('')
    expect(messages(saying('Die Hundehütte ist klein.'))).toContain('"Hundehütte"')
    expect(messages(saying('Die Katze steht früh.'))).toContain('"steht"')
    expect(messages(saying('Der hund schläft.'))).toContain('"hund"')
  })

  it('leaves the proper names out, with their genitive', () => {
    expect(messages(saying('Minkas Hund schläft.'))).toBe('')
  })

  it('refuses too many new words, a new word that is not in the story and one the course teaches already', () => {
    const word = sampleStory().chapters[0]?.words[0]
    if (word === undefined) throw new Error('the sample story has a new word')
    const often = withChapter((c) => ({ ...c, paragraphs: [...c.paragraphs, ...[1, 2, 3, 4].map(() => [{ text: 'Der Garten ist klein.', translation: 'x' }])] }))
    expect(codes(buildStory(often).findings)).toContain('story-new-words')
    const unused = withChapter((c) => ({ ...c, words: [...c.words, { ...word, id: 'zaun', term: 'Zaun', plural: 'Zäune' }] }))
    expect(codes(buildStory(unused).findings)).toContain('story-word-unused')
    const taught = withChapter((c) => ({ ...c, words: [...c.words, { ...word, id: 'hund', term: 'Hund', plural: 'Hunde' }] }))
    expect(codes(buildStory(taught).findings)).toContain('story-word-taught')
  })

  it('refuses a story after a unit that does not exist, of another level, or without a review', () => {
    expect(codes(buildStory({ ...sampleStory(), after: 'nirgends' }).findings)).toContain('story-after')
    expect(codes(buildStory({ ...sampleStory(), level: 'A2' }).findings)).toContain('story-after')
    const { review: _review, ...unread } = sampleStory()
    expect(codes(buildStory(unread).findings)).toContain('review-missing')
  })

  it('refuses a chapter of the wrong size, without questions, or with a foreign id', () => {
    expect(codes(buildStory(withChapter((c) => ({ ...c, paragraphs: c.paragraphs.slice(0, 1) }))).findings)).toContain('story-chapter-length')
    expect(codes(buildStory(withChapter((c) => ({ ...c, questions: [] }))).findings)).toContain('story-questions')
    expect(codes(buildStory(withChapter((c) => ({ ...c, id: 'morgen' }))).findings)).toContain('story-chapter-id')
  })

  it('limits the length of a sentence, and counts a short exchange sentence by sentence', () => {
    const nine = 'Die Katze ist klein und der Hund ist klein'
    const long = (text: string): readonly string[] => codes(buildStory(saying(text)).findings).filter((c) => c === 'sentence-length')
    expect(long(`${nine}.`)).toEqual([])
    expect(long(`„${nine}! ${nine}.“`)).toEqual([])
    expect(long(`${nine} und ${nine}.`)).toEqual(['sentence-length'])
  })

  it('takes the endings of a possessive with the grammar point that teaches them', () => {
    expect(GERMAN_POINT_WORDS.get('accusative-masculine')).toEqual(expect.arrayContaining(['meinen', 'deinen', 'unseren']))
    expect(GERMAN_POINT_WORDS.get('dative-prepositions')).toEqual(expect.arrayContaining(['meinem', 'meiner']))
    expect(messages(saying('Meinen Hund.'))).toContain('Meinen')
  })

  it('refuses a question whose answer is not an option', () => {
    const wrong = withChapter((c) => ({ ...c, questions: c.questions.map((q) => ({ ...q, answer: 9 })) }))
    expect(codes(buildStory(wrong).findings)).toContain('schema')
  })

  it('reads a catalog written before there were stories', () => {
    const { stories: _stories, ...before } = buildStory(sampleStory()).catalog
    expect(CatalogSchema.parse(before).stories).toEqual([])
  })

  it('can read the words of German only, so far', () => {
    expect(LANGUAGES.filter((l) => formsFor(l) !== null)).toEqual(['de'])
  })
})

describe('the ids of the stories in the lock', () => {
  const locked: IdsLock = { ...sampleLock(), stories: { 'der-lange-tag': ['der-lange-tag-morgen'] } }

  it('writes them, and keeps a published one from getting lost', () => {
    const model = buildStory(sampleStory()).models[0]
    if (model === undefined) throw new Error('the sample builds a model')
    expect(updateLock(model, sampleLock()).lock.stories).toEqual(locked.stories)
    const renamed = withChapter((c) => ({ ...c, id: 'der-lange-tag-abend' }))
    expect(codes(buildStory(renamed, locked).findings)).toContain('lock-lost')
  })

  it('takes a story away only when it is named with a reason', () => {
    const none = buildContent(sampleTree(), NOW).models[0]
    if (none === undefined) throw new Error('the sample builds a model')
    expect(updateLock(none, locked).problems.join()).toContain('story der-lange-tag is gone')
    const taken = updateLock(none, locked, { removals: { 'der-lange-tag': 'too hard' }, renames: {} })
    expect(taken.problems).toEqual([])
    expect(taken.lock.stories).toEqual({})
    expect(taken.lock.removed).toEqual([{ id: 'der-lange-tag', reason: 'too hard' }])
  })
})
