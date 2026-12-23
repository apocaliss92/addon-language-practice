import { describe, expect, it } from 'vitest'
import { keysOf } from '../../../../shared/layout.js'
import { addDictionaryWord, emptyProgress, removeDictionaryWord, type Progress } from '../../../../shared/progress.js'
import { wordCardOf } from '../../../../shared/dictionary/review-words.js'
import { loadPair, persistPair, type KeyValues } from '../../phone-store.js'
import { cardTurns } from '../../review/training.js'
import { buildPlan } from '../../today/plan.js'
import { dictionaryCards, dictionaryWordRows, planCards } from '../word-cards.js'

const ZONE = 'UTC'
const DAY = '2030-03-10'
const THEN = new Date('2030-03-09T08:00:00Z')
const NOW = new Date('2030-03-10T12:00:00Z')
const FAHREN = 'wd.de.fahren.0000001'
const BAHNHOF = 'wd.de.bahnhof.0000002'

function withWords(): Progress {
  const start = emptyProgress('it-de', THEN)
  const one = addDictionaryWord(start, FAHREN, { term: 'fahren', meaning: 'andare, guidare', pos: 'verb' }, THEN)
  if (!one.ok) throw new Error('fahren was refused')
  const two = addDictionaryWord(one.progress, BAHNHOF, { term: 'Bahnhof', meaning: 'stazione', pos: 'noun', gender: 'masculine' }, THEN)
  if (!two.ok) throw new Error('Bahnhof was refused')
  return two.progress
}

const planOf = (progress: Progress, cards: ReadonlyMap<string, unknown>) => buildPlan({ progress, pool: [], cardIds: new Set(cards.keys()), day: DAY, zone: ZONE, minutes: 10, activities: ['cards'] })
const dueIds = (progress: Progress, cards: ReadonlyMap<string, unknown>): readonly string[] => planOf(progress, cards).groups.flatMap((g) => g.entries.map((e) => e.id))

describe('the cards of the daily plan', () => {
  const lesson = new Map(dictionaryCards(withWords(), 'de', 'A1').entries()).get(wordCardOf(FAHREN))
  const lessons = new Map(lesson === undefined ? [] : [['hund:recognise', lesson]])

  it('are the lessons’ cards and the cards of the dictionary words in review', () => {
    expect([...planCards(lessons, withWords(), 'de', 'A1').keys()].sort()).toEqual(['hund:recognise', wordCardOf(BAHNHOF), wordCardOf(FAHREN)].sort())
  })

  it('are the lessons’ cards alone while the progress or the learned language is not known', () => {
    expect(planCards(lessons, null, 'de', 'A1')).toBe(lessons)
    expect(planCards(lessons, withWords(), null, 'A1')).toBe(lessons)
  })
})

describe('the cards of the dictionary words in review', () => {
  it('are built from what the progress keeps of each word: the term, the meaning, the gender of a noun', () => {
    const cards = dictionaryCards(withWords(), 'de', 'A1')
    expect([...cards.keys()].sort()).toEqual([wordCardOf(BAHNHOF), wordCardOf(FAHREN)].sort())
    const noun = cards.get(wordCardOf(BAHNHOF))
    expect(noun?.language).toBe('de')
    expect(noun?.item).toMatchObject({ kind: 'word', pos: 'noun', term: 'Bahnhof', meaning: 'stazione', gender: 'masculine' })
    expect(cards.get(wordCardOf(FAHREN))?.item).toMatchObject({ kind: 'word', pos: 'verb', term: 'fahren', meaning: 'andare, guidare' })
  })

  it('a word taken out of review has no card to show', () => {
    const cards = dictionaryCards(removeDictionaryWord(withWords(), FAHREN, NOW), 'de', 'A1')
    expect([...cards.keys()]).toEqual([wordCardOf(BAHNHOF)])
  })

  it('a part of speech the lessons do not have (an article, a name) is shown as a plain word', () => {
    const added = addDictionaryWord(emptyProgress('it-de', THEN), 'wd.de.der.0000003', { term: 'der', meaning: 'il', pos: 'article' }, THEN)
    if (!added.ok) throw new Error('refused')
    expect(dictionaryCards(added.progress, 'de', 'A1').get(wordCardOf('wd.de.der.0000003'))?.item).toMatchObject({ kind: 'word', pos: 'other', term: 'der' })
  })
})

describe('the daily plan and free training with dictionary words', () => {
  it('ask the dictionary words that are due', () => {
    const progress = withWords()
    const cards = dictionaryCards(progress, 'de', 'A1')
    expect([...dueIds(progress, cards)].sort()).toEqual([wordCardOf(BAHNHOF), wordCardOf(FAHREN)].sort())
    expect(cardTurns(progress, new Set(cards.keys()), DAY, ZONE).map((t) => t.id).sort()).toEqual([wordCardOf(BAHNHOF), wordCardOf(FAHREN)].sort())
  })

  it('never ask the card of a word that was dropped, though the caller still lists it (a sitting that started before the removal)', () => {
    const before = withWords()
    const stale = dictionaryCards(before, 'de', 'A1')
    const after = removeDictionaryWord(before, FAHREN, NOW)
    expect(after.cards[wordCardOf(FAHREN)]).toBeDefined()
    expect(dueIds(after, stale)).toEqual([wordCardOf(BAHNHOF)])
    expect(cardTurns(after, new Set(stale.keys()), DAY, ZONE).map((t) => t.id)).toEqual([wordCardOf(BAHNHOF)])
  })
})

describe('the words on the phone', () => {
  function memory(): KeyValues & { readonly data: Map<string, string> } {
    const data = new Map<string, string>()
    return { data, getItem: async (key) => data.get(key) ?? null, setItem: async (key, value) => void data.set(key, value), removeItem: async (key) => void data.delete(key) }
  }

  it('come back when the pair is read again: the list is a value of its own, read with the head', async () => {
    const store = memory()
    const progress = withWords()
    await persistPair(store, null, { progress, outbox: [] })
    expect(store.data.has(keysOf('it-de').words)).toBe(true)
    const loaded = await loadPair(store, 'it-de', NOW, ZONE, () => 'id')
    expect(Object.keys(loaded.state.progress.words).sort()).toEqual([BAHNHOF, FAHREN].sort())
    expect(loaded.state.progress.words[BAHNHOF]).toMatchObject({ term: 'Bahnhof', meaning: 'stazione' })
  })
})

describe('the dictionary words in the learner\'s word list', () => {
  it('are rows under one heading, and a word taken out of review is not one of them', () => {
    const rows = dictionaryWordRows(withWords(), 'de', 'A1', 'Dal dizionario')
    expect(rows.map((r) => [r.id, r.cardId, r.unit, r.strength])).toEqual([
      [FAHREN, wordCardOf(FAHREN), 'Dal dizionario', 'new'],
      [BAHNHOF, wordCardOf(BAHNHOF), 'Dal dizionario', 'new'],
    ])
    expect(dictionaryWordRows(removeDictionaryWord(withWords(), FAHREN, NOW), 'de', 'A1', 'x').map((r) => r.id)).toEqual([BAHNHOF])
  })
})
