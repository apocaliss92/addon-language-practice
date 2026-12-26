import { describe, expect, it } from 'vitest'
import { STORY_INDEX_MAX_BYTES, STORY_MAX_BYTES, buildContent, sizeFindings } from '../build.js'
import { updateLock } from '../lock.js'
import { sampleLock, sampleTree, sampleUnit } from '../../shared/content/__tests__/sample.js'
import type { UnitFile } from '../../shared/content/lesson.js'
import { StoryIndexSchema, StorySchema, type Story, type StoryChapter } from '../../shared/content/story.js'
import { CatalogSchema, type IdsLock } from '../../shared/content/catalog.js'
import { LANGUAGES } from '../../shared/content/common.js'
import { GERMAN_POINT_WORDS } from '../german/forms.js'
import { formsFor } from '../known-words.js'
import { NOW, codes } from './helpers.js'
import { sampleStory } from './sample-story.js'

function buildStory(story: unknown, lock: IdsLock = sampleLock(), unit: UnitFile = sampleUnit()) {
  const pair = sampleTree().pairs[0]
  if (pair === undefined) throw new Error('sample has a pair')
  const levels = pair.levels.map((level) => ({ ...level, units: level.units.map((u) => ({ ...u, json: unit })) }))
  return buildContent({ pairs: [{ ...pair, levels, lock: { file: 'it-de/ids.lock.json', json: lock }, stories: [{ file: 'it-de/stories/der-lange-tag.json', json: story }] }] }, NOW)
}

/** The sample unit with its one lesson teaching a grammar point. */
const unitTeaching = (grammarTag: string): UnitFile => {
  const unit = sampleUnit()
  return { ...unit, lessons: unit.lessons.map((lesson) => ({ ...lesson, grammarTag })) }
}
const named = (story: Story, ...names: Story['names']): Story => ({ ...story, names: [...story.names, ...names] })
const nameFindings = (story: Story): readonly string[] => buildStory(story).findings.filter((f) => f.code.startsWith('story-name')).map((f) => `${f.code}: ${f.message}`)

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
    expect(index.stories[0]).toMatchObject({ id: 'der-lange-tag', chapters: ['der-lange-tag-morgen'] })
    // what the list shows and sorts by, and nothing a story file or the catalog says already
    expect(Object.keys(index.stories[0] ?? {}).toSorted()).toEqual(['chapters', 'id', 'level', 'title', 'vocabulary', 'words'])
    expect(built.catalog.stories[0]?.files.map((f) => f.id)).toEqual(['der-lange-tag'])
  })

  it('counts every running word but the names, each under the lesson that teaches it', () => {
    const index = StoryIndexSchema.parse(JSON.parse(buildStory(sampleStory()).files.find((f) => f.path === 'it-de/stories/index.json')?.content ?? 'null'))
    const header = index.stories[0]
    const [plain, items] = header?.vocabulary[0]?.lessons['hund-und-katze'] ?? [0, {}]
    const known = plain + Object.values(items).reduce((n, count) => n + count, 0)
    expect(header?.vocabulary.map((v) => [v.level, Object.keys(v.lessons)])).toEqual([['A1', ['hund-und-katze']]])
    expect(items['hund']).toBeGreaterThan(0)
    // "ist", "klein", "früh": words the examples of the lesson show, and no item lists
    expect(plain).toBeGreaterThan(0)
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

  it('reads the first word of a sentence, or of a quotation, without its capital, and no other', () => {
    // the course shows "Der Hund schläft.": the article is known in the middle of a sentence too
    expect(messages(saying('Die Katze schläft, der Hund schläft.'))).toBe('')
    // the story opens a sentence with a taught word
    expect(messages(saying('Klein ist die Katze.'))).toBe('')
    expect(messages(saying('Die Katze schläft: „Klein ist der Hund.“'))).toBe('')
    expect(messages(saying('Die Katze ist Klein.'))).toContain('"Klein"')
  })

  it('takes a name only when it is declared a person or a place', () => {
    expect(codes(buildStory({ ...sampleStory(), names: ['Minka'] }).findings)).toContain('schema')
    expect(codes(buildStory({ ...sampleStory(), names: [{ name: 'Minka', kind: 'thing' }] }).findings)).toContain('schema')
  })

  it('refuses a common word passed off as a name', () => {
    // a noun with its article is not a person, whatever the list says
    const person = named(saying('Der Elefant schläft.'), { name: 'Elefant', kind: 'person' })
    expect(messages(person)).toBe('')
    expect(nameFindings(person).join()).toContain('story-name-person')
    // a place is said to be somewhere at least once
    const place = named(saying('Der Elefant schläft.'), { name: 'Elefant', kind: 'place' })
    expect(nameFindings(place).join()).toContain('story-name-place')
    expect(nameFindings(named(saying('Die Katze ist klein in Bremen.'), { name: 'Bremen', kind: 'place' }))).toEqual([])
    expect(nameFindings(named(saying('Die Katze schläft in der Gartenstraße.'), { name: 'Gartenstraße', kind: 'place' }))).toEqual([])
    // a name is written with a capital, and is in the story
    expect(nameFindings(named(saying('Die Katze ist klein.'), { name: 'klein', kind: 'person' })).join()).toContain('story-name-form')
    expect(nameFindings(named(sampleStory(), { name: 'Bruno', kind: 'person' })).join()).toContain('story-name-unused')
    expect(nameFindings(named(sampleStory(), { name: 'Minka', kind: 'person' })).join()).toContain('story-name-twice')
    expect(nameFindings(sampleStory())).toEqual([])
  })

  it('reads the title of the story like its text', () => {
    expect(messages({ ...sampleStory(), title: 'Minka und der Elefant' })).toContain('"Elefant"')
    const before = StoryIndexSchema.parse(JSON.parse(buildStory(sampleStory()).files.find((f) => f.path === 'it-de/stories/index.json')?.content ?? 'null')).stories[0]?.words ?? 0
    const after = StoryIndexSchema.parse(JSON.parse(buildStory({ ...sampleStory(), title: 'Minka' }).files.find((f) => f.path === 'it-de/stories/index.json')?.content ?? 'null')).stories[0]?.words ?? 0
    // "Minka ist klein" against "Minka": two running words fewer
    expect(before - after).toBe(2)
  })

  it('takes the title as the example of a new word it brings, in the first chapter only', () => {
    const titled = (at: number): Story => {
      const story = sampleStory()
      const first = story.chapters[0]
      if (first === undefined) throw new Error('the sample story has a chapter')
      const withTitle: StoryChapter = { ...first, words: first.words.map((w) => ({ ...w, examples: [{ text: 'Der Garten', translation: 'Il giardino' }] })) }
      const plain: StoryChapter = { ...first, id: 'der-lange-tag-abend', words: [] }
      return { ...story, title: 'Der Garten', chapters: at === 0 ? [withTitle] : [plain, { ...withTitle, paragraphs: withTitle.paragraphs.slice(1) }] }
    }
    expect(codes(buildStory(titled(0)).findings)).toEqual([])
    expect(codes(buildStory(titled(1)).findings)).toContain('story-word-example')
  })

  it('takes a form that rests on a grammar point only once a lesson has taught that point', () => {
    // no lesson of the course teaches the dative plural: the form is not known, it does not fall open
    expect(messages(saying('Die Katze schläft, Hunden.'))).toContain('"Hunden"')
    const taught = buildStory(saying('Die Katze schläft, Hunden.'), sampleLock(), unitTeaching('dative-plural'))
    expect(taught.findings.filter((f) => f.code === 'story-word').map((f) => f.message).join()).not.toContain('"Hunden"')
  })

  it('takes reported speech and a declined participle only once a lesson has taught the point', () => {
    /** The words the build refuses in a story with this text, when the one lesson teaches `aufstehen` with its preterite, and `tag`. */
    const refused = (text: string, tag: string): string => {
      const unit = unitTeaching(tag)
      const lessons = unit.lessons.map((l) => ({ ...l, items: l.items.map((i) => (i.kind === 'word' && i.pos === 'verb' ? { ...i, preterite: 'stand auf', participle: 'aufgestanden' } : i)) }))
      return buildStory(saying(text), sampleLock(), { ...unit, lessons }).findings.filter((f) => f.code === 'story-word').map((f) => f.message).join()
    }
    const cases = [
      ['Die Katze schläft, Minka stünde früh auf.', '"stünde"', 'konjunktiv-strong-forms'],
      ['Die Katze schläft, der aufgestandene Hund ist klein.', '"aufgestandene"', 'participle-past-adjective'],
      ['Die Katze schläft, der aufstehende Hund ist klein.', '"aufstehende"', 'participle-present-adjective'],
      ['Die Katze schläft, ihr stehet früh auf.', '"stehet"', 'konjunktiv-1-forms'],
    ] as const
    for (const [text, word, tag] of cases) {
      expect(refused(text, 'dative-plural')).toContain(word)
      expect(refused(text, tag)).not.toContain(word)
    }
    // the prefix is still asked for, and a wrong form stays wrong with the point taught
    expect(refused('Die Katze schläft, Minka stünde früh.', 'konjunktiv-strong-forms')).toContain('"stünde"')
    expect(refused('Die Katze schläft, Minka stande früh auf.', 'konjunktiv-strong-forms')).toContain('"stande"')
    expect(refused('Die Katze schläft, der aufgestehene Hund ist klein.', 'participle-past-adjective')).toContain('"aufgestehene"')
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

  it('limits the size of a story and of the list of the stories', () => {
    const { catalog } = buildStory(sampleStory())
    const sized = (index: number, story: number) => ({ ...catalog, stories: catalog.stories.map((s) => ({ ...s, index: { ...s.index, bytes: index }, files: s.files.map((f) => ({ ...f, bytes: story })) })) })
    expect(codes(sizeFindings(sized(STORY_INDEX_MAX_BYTES, STORY_MAX_BYTES)))).toEqual([])
    expect(codes(sizeFindings(sized(STORY_INDEX_MAX_BYTES, STORY_MAX_BYTES + 1)))).toEqual(['story-size'])
    expect(codes(sizeFindings(sized(STORY_INDEX_MAX_BYTES + 1, STORY_MAX_BYTES)))).toEqual(['story-index-size'])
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

  it('says which published story, and which chapter, is gone', () => {
    const more: IdsLock = { ...sampleLock(), stories: { ...locked.stories, 'der-weg': ['der-weg-eins'] } }
    const lost = buildStory(sampleStory(), more).findings.filter((f) => f.code === 'lock-lost').map((f) => f.message)
    expect(lost).toHaveLength(2)
    expect(lost.join()).toContain('story der-weg was published and is gone')
    expect(lost.join()).toContain('chapter der-weg-eins was published and is gone')
    expect(codes(buildStory(sampleStory(), locked).findings)).toEqual([])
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
