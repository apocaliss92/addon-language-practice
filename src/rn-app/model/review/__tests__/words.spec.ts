import { describe, expect, it } from 'vitest'
import type { LevelContent, LessonItem } from '../../../../shared/content-schema.js'
import { recogniseCard } from '../../../../shared/id-maps.js'
import { addWords, emptyProgress } from '../../../../shared/progress.js'
import { filterWords, wordCatalog, wordCounts, wordRows } from '../words.js'

const NOW = new Date('2030-03-01T10:00:00Z')
const noun = (id: string, term: string, meaning: string, gender: 'masculine' | 'feminine' | 'neuter', plural: string): LessonItem => ({ id, kind: 'word', pos: 'noun', term, meaning, level: 'A1', gender, plural, examples: [{ text: 'x', translation: 'y' }] })
const verb = (id: string, term: string, meaning: string): LessonItem => ({ id, kind: 'word', pos: 'verb', term, meaning, level: 'A1', auxiliary: 'sein', participle: 'umgestiegen', examples: [{ text: 'x', translation: 'y' }] })
const lesson = (id: string, items: LessonItem[]) => ({ id, title: id, canDo: 'c', topic: 'public' as const, grammar: 'g', intro: { text: 't', examples: [] }, items, exercises: [] })
const unit = (id: string, title: string, items: LessonItem[]) => ({ schemaVersion: 2 as const, pair: 'it-de', level: 'A1' as const, id, title, lessons: [lesson(`${id}-l`, items)] })
const content: LevelContent = {
  id: 'it-de-a1', from: 'it', to: 'de', level: 'A1', title: 'A1', version: '1', units: [
    unit('u1', 'In viaggio', [noun('anschluss', 'Anschluss', 'la coincidenza', 'masculine', 'Anschlüsse'), verb('umsteigen', 'umsteigen', 'cambiare treno')]),
    unit('u2', 'A tavola', [noun('brot', 'Brot', 'il pane', 'neuter', 'Brote')]),
  ],
}

describe('the words of the learner', () => {
  const catalog = wordCatalog([content])
  it('lists every word in the content`s order, each under its unit', () => {
    expect(catalog.map((w) => [w.id, w.unit])).toEqual([['anschluss', 'In viaggio'], ['umsteigen', 'In viaggio'], ['brot', 'A tavola']])
  })

  it('shows only words the learner has a card for: the progress is the source, not the content', () => {
    const progress = addWords(emptyProgress('it-de', NOW), [{ id: recogniseCard('anschluss') }], NOW)
    expect(wordRows(catalog, progress).map((r) => r.id)).toEqual(['anschluss'])
    expect(wordRows(catalog, emptyProgress('it-de', NOW))).toEqual([])
  })

  const progress = (() => {
    const p = addWords(emptyProgress('it-de', NOW), [recogniseCard('anschluss'), recogniseCard('umsteigen'), recogniseCard('brot')].map((id) => ({ id })), NOW)
    return { ...p, cards: { ...p.cards, [recogniseCard('anschluss')]: { ...p.cards[recogniseCard('anschluss')]!, state: 'review' as const, reps: 2, stability: 3 } } }
  })()

  it('counts all, the unsure and the new', () => {
    expect(wordCounts(wordRows(catalog, progress))).toEqual({ all: 3, unsure: 1, new: 2 })
  })

  it('filters by strength, and by a search that ignores case and accents in the word, its plural and its meaning', () => {
    const rows = wordRows(catalog, progress)
    expect(filterWords(rows, 'unsure', '').map((r) => r.id)).toEqual(['anschluss'])
    expect(filterWords(rows, 'new', '').map((r) => r.id)).toEqual(['umsteigen', 'brot'])
    expect(filterWords(rows, 'all', 'COINCIDENZA').map((r) => r.id)).toEqual(['anschluss'])
    expect(filterWords(rows, 'all', 'anschlusse').map((r) => r.id)).toEqual(['anschluss'])
    expect(filterWords(rows, 'all', 'pane').map((r) => r.id)).toEqual(['brot'])
    expect(filterWords(rows, 'unsure', 'pane')).toEqual([])
    expect(filterWords(rows, 'all', '   ').map((r) => r.id)).toHaveLength(3)
  })
})

describe('searching a reflexive verb', () => {
  const reflexive: LessonItem = { id: 'aergern', kind: 'word', pos: 'verb', term: 'ärgern', meaning: 'irritarsi', level: 'A2', reflexive: true, examples: [{ text: 'x', translation: 'y' }] }
  const rows = (() => {
    const modules: LevelContent[] = [{ ...content, units: [unit('u3', 'Salute', [reflexive])] }]
    const p = addWords(emptyProgress('it-de', NOW), [{ id: recogniseCard('aergern') }], NOW)
    return wordRows(wordCatalog(modules), p)
  })()
  it('finds it by the pronoun as it is written on the card, and by the bare lemma', () => {
    expect(filterWords(rows, 'all', 'sich ärgern').map((r) => r.id)).toEqual(['aergern'])
    expect(filterWords(rows, 'all', 'argern').map((r) => r.id)).toEqual(['aergern'])
  })
})
