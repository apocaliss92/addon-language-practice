import { describe, expect, it } from 'vitest'
import { emptyProgress, markExercise } from '../../../shared/progress.js'
import type { LevelContent } from '../../../shared/content-schema.js'
import * as make from './make.js'
import { levelAfterProgress, cardIndex, labelTerm, termShown } from '../level-flow.js'
import { finishLesson } from '../../../shared/__tests__/fixtures.js'

/** The content below is spoken exercises: counted as a device that can speak would. */
const ALL = { speak: true, recognise: true }
const NOW = new Date('2026-03-10T08:00:00.000Z')

function module(level: 'A1' | 'A2', lessonIds: readonly string[]): LevelContent {
  return {
    id: `en-it-${level.toLowerCase()}`,
    from: 'en',
    to: 'it',
    level,
    title: level,
    version: '1.0.0',
    units: [
      {
        schemaVersion: 2,
        pair: 'en-it',
        level,
        id: `${level.toLowerCase()}-u1`,
        title: 'Unit',
        lessons: lessonIds.map((id) => ({
          id,
          title: id,
          canDo: 'I can.',
          topic: 'personal' as const,
          grammar: 'g',
          intro: { text: 'Intro.', examples: [{ text: 'a', translation: 'b' }, { text: 'c', translation: 'd' }] },
          items: [{ kind: 'word' as const, pos: 'interjection' as const, id: `w-${id}`, term: `term ${id}`, meaning: `meaning ${id}`, level, examples: [{ text: 'x', translation: 'y' }] }],
          exercises: Array.from({ length: 10 }, (_, i) => make.pronunciation(`e-${id}-${i}`, 'p', 'm')),
        })),
      },
    ],
  }
}

describe('levelAfterProgress', () => {
  const modules = [module('A1', ['a1-l1', 'a1-l2']), module('A2', ['a2-l1'])]

  it('keeps the level while a lesson of it is below the pass score', () => {
    let p = finishLesson(emptyProgress('en-it', NOW), 'a1-l1', 0.9, NOW, 'UTC')
    p = finishLesson(p, 'a1-l2', 0.5, NOW, 'UTC')
    expect(levelAfterProgress(p, modules, 'A1', ALL)).toBe('A1')
  })

  it('moves up to the next downloaded level once every unit of the current one is done', () => {
    let p = finishLesson(emptyProgress('en-it', NOW), 'a1-l1', 0.9, NOW, 'UTC')
    p = finishLesson(p, 'a1-l2', 0.7, NOW, 'UTC')
    expect(levelAfterProgress(p, modules, 'A1', ALL)).toBe('A2')
  })

  it('a level whose lessons were all skipped moves up: a skip never blocks completion', () => {
    let p = emptyProgress('en-it', NOW)
    for (const id of ['a1-l1', 'a1-l2']) for (let i = 0; i < 10; i += 1) p = markExercise(p, id, `e-${id}-${i}`, 'skipped', NOW, 'UTC', [])
    expect(levelAfterProgress(p, modules, 'A1', ALL)).toBe('A2')
  })

  it('a lesson with nothing this device can do does not hold the level back', () => {
    expect(levelAfterProgress(emptyProgress('en-it', NOW), modules, 'A1', { speak: false, recognise: false })).toBe('A2')
  })

  it('stays when the next level is not downloaded, and when the current level has no module', () => {
    let p = finishLesson(emptyProgress('en-it', NOW), 'a1-l1', 1, NOW, 'UTC')
    p = finishLesson(p, 'a1-l2', 1, NOW, 'UTC')
    expect(levelAfterProgress(p, [modules[0] as LevelContent], 'A1', ALL)).toBe('A1')
    expect(levelAfterProgress(p, [], 'A1', ALL)).toBe('A1')
  })
})

describe('cardIndex', () => {
  it('finds a review card by its id across levels', () => {
    const index = cardIndex([module('A1', ['a1-l1']), module('A2', ['a2-l1'])])
    expect(index.get('w-a2-l1:recognise')?.item.meaning).toBe('meaning a2-l1')
    expect(index.get('w-a2-l1')).toBeUndefined()
  })
})

describe('termShown', () => {
  it('writes a noun of a language with genders with its article, and anything else as it is', () => {
    const noun = { kind: 'word' as const, pos: 'noun' as const, id: 'caffe', term: 'caffè', meaning: 'coffee', level: 'A1' as const, gender: 'masculine' as const, plural: 'caffè', illustrable: true, examples: [{ text: 'x', translation: 'y' }] }
    expect(termShown(noun, 'it')).toBe('il caffè')
    expect(termShown(noun, 'en')).toBe('caffè')
    expect(termShown({ ...noun, id: 'acqua', term: 'acqua', gender: 'feminine' as const }, 'it')).toBe("l'acqua")
    expect(termShown({ ...noun, pos: 'adjective' as const }, 'it')).toBe('caffè')
  })
})

describe('a reflexive verb on a card', () => {
  const verb = { kind: 'word' as const, pos: 'verb' as const, id: 'aergern', term: 'ärgern', meaning: 'irritarsi', level: 'A2' as const, reflexive: true, examples: [{ text: 'x', translation: 'y' }] }
  const noun = { kind: 'word' as const, pos: 'noun' as const, id: 'hund', term: 'Hund', meaning: 'cane', level: 'A1' as const, gender: 'masculine' as const, plural: 'Hunde', examples: [{ text: 'x', translation: 'y' }] }
  it('reads with its pronoun in the term and in the label', () => {
    expect(termShown(verb, 'de')).toBe('sich ärgern')
    expect(labelTerm(verb, 'de')).toBe('sich ärgern')
  })
  it('a noun with an article is labelled by its bare term, the gender box carries the article', () => {
    expect(labelTerm(noun, 'de')).toBe('Hund')
    expect(labelTerm(noun, 'en')).toBe('Hund')
  })
})
