import { describe, expect, it } from 'vitest'
import type { Idiom } from '../../../../shared/content-schema.js'
import { recogniseCard } from '../../../../shared/id-maps.js'
import { addWords, emptyProgress } from '../../../../shared/progress.js'
import { choice, idiomMeaning } from '../../__tests__/make.js'
import { extraExercise } from '../../today/__tests__/world.js'
import { answersOfScope, deckStateOf, practiceTurns, readDeck, type LevelDeck, filterIdioms, idiomLevels, idiomRows, practiceFor } from '../idiom-list.js'

const NOW = new Date('2030-03-01T10:00:00Z')
const idiom = (id: string, term: string, meaning: string, level: Idiom['level'], theme: string): Idiom => ({ id, kind: 'idiom', term, meaning, level, literal: 'l', equivalence: 'none', register: 'neutral', usage: 'u', examples: [{ text: 'a', translation: 'b' }, { text: 'c', translation: 'd' }], theme })
const decks = [
  { level: 'A1' as const, deck: { idioms: [idiom('hund', 'Da liegt der Hund begraben.', 'ecco il problema', 'A1', 'Animali'), idiom('wurst', 'Das ist mir Wurst.', 'non mi importa', 'A1', 'Cibo')] } },
  { level: 'B1' as const, deck: { idioms: [idiom('katze', 'die Katze im Sack kaufen', 'comprare alla cieca', 'B1', 'Animali')] } },
]

describe('the idioms', () => {
  const rows = idiomRows(decks.map((d) => d.deck.idioms).flat(), emptyProgress('it-de', NOW))

  it('say new, in review or learned from the learner`s card', () => {
    const p = addWords(emptyProgress('it-de', NOW), [{ id: recogniseCard('hund') }, { id: recogniseCard('wurst') }], NOW)
    const learned = { ...p, cards: { ...p.cards, [recogniseCard('hund')]: { ...p.cards[recogniseCard('hund')]!, state: 'review' as const, reps: 4, stability: 60 }, [recogniseCard('wurst')]: { ...p.cards[recogniseCard('wurst')]!, state: 'review' as const, reps: 1, stability: 2 } } }
    const withStatus = idiomRows(decks.flatMap((d) => d.deck.idioms), learned)
    expect(withStatus.map((r) => [r.id, r.status])).toEqual([['hund', 'learned'], ['wurst', 'review'], ['katze', 'new']])
  })

  it('are grouped by theme with the count of each, in the order the themes first appear', () => {
    const { groups } = filterIdioms(rows, null, '')
    expect(groups.map((g) => [g.title, g.rows.length])).toEqual([['Animali', 2], ['Cibo', 1]])
  })

  it('narrow by level and by a search in the idiom or its meaning, ignoring case and accents', () => {
    expect(filterIdioms(rows, 'B1', '').groups.flatMap((g) => g.rows.map((r) => r.id))).toEqual(['katze'])
    expect(filterIdioms(rows, null, 'HUND').groups.flatMap((g) => g.rows.map((r) => r.id))).toEqual(['hund'])
    expect(filterIdioms(rows, null, 'alla cieca').groups.flatMap((g) => g.rows.map((r) => r.id))).toEqual(['katze'])
    expect(filterIdioms(rows, 'A1', 'katze').groups).toEqual([])
  })

  it('the learner`s own are the ones past new', () => {
    const p = addWords(emptyProgress('it-de', NOW), [{ id: recogniseCard('wurst') }], NOW)
    const met = { ...p, cards: { ...p.cards, [recogniseCard('wurst')]: { ...p.cards[recogniseCard('wurst')]!, state: 'review' as const, stability: 2 } } }
    const mine = idiomRows(decks.flatMap((d) => d.deck.idioms), met).filter((r) => r.status !== 'new')
    expect(mine.map((r) => r.id)).toEqual(['wurst'])
  })

  it('lists the levels the decks cover, and a single level is no choice', () => {
    expect(idiomLevels(rows)).toEqual(['A1', 'B1'])
    expect(idiomLevels(rows.filter((r) => r.level === 'A1'))).toEqual([])
  })
})

describe('the exercises that ask about one idiom', () => {
  const pool = [
    extraExercise(idiomMeaning('i-1', 'Da liegt der Hund begraben.', ['a', 'b'], 0, ['hund'])),
    extraExercise(choice('c-1', 'y', ['a', 'b'], 0, ['hund'])),
    extraExercise(idiomMeaning('i-2', 'w', ['a', 'b'], 0, ['wurst'])),
  ]
  it('are the idiom exercises that name it, no others', () => {
    expect(practiceFor(pool, 'hund').map((p) => p.exercise.id)).toEqual(['i-1'])
    expect(practiceFor(pool, 'nothing')).toEqual([])
    expect(practiceTurns(practiceFor(pool, 'hund'))).toEqual([{ kind: 'exercise', id: 'i-1', group: 'free', again: false }])
  })
})

describe('what the screen knows about the decks', () => {
  const ok: LevelDeck = { level: 'A1', result: 'deck' }
  it('is loading until every level has answered', () => {
    expect(deckStateOf([{ level: 'A1', result: 'pending' }, ok])).toBe('loading')
  })
  it('is failed only when no level could be read and one could not', () => {
    expect(deckStateOf([{ level: 'A1', result: 'failed' }, { level: 'A2', result: 'failed' }])).toBe('failed')
  })
  it('is partial when some levels could not be read, and ready when all could', () => {
    expect(deckStateOf([ok, { level: 'A2', result: 'failed' }])).toBe('partial')
    expect(deckStateOf([ok, { level: 'A2', result: 'none' }])).toBe('ready')
  })
  it('is empty when the levels have no deck, which is not a failure', () => {
    expect(deckStateOf([{ level: 'A1', result: 'none' }])).toBe('empty')
    expect(deckStateOf([])).toBe('empty')
  })
})

describe('reading one level`s deck', () => {
  it('a loader that throws before it returns a promise is a failed deck, with the reason', async () => {
    const read = await readDeck((_entry: string) => {
      throw new Error('disk gone')
    }, 'A1')
    expect(read.answer).toEqual({ result: 'failed', idioms: [] })
    expect(read.error).toBe('disk gone')
  })

  it('a rejected promise is the same failed deck, a missing deck is none, a deck is its idioms', async () => {
    expect((await readDeck(() => Promise.reject(new Error('offline')), 'A1')).answer.result).toBe('failed')
    expect((await readDeck(() => Promise.resolve(null), 'A1')).answer.result).toBe('none')
    const read = await readDeck(() => Promise.resolve({ schemaVersion: 2 as const, pair: 'de-it', level: 'A1' as const, idioms: [idiom('a', 'A', 'a', 'A1', 't')] }), 'A1')
    expect(read.answer.result).toBe('deck')
    expect(read.error).toBeNull()
  })
})

describe('the answers of a pair that was left', () => {
  const stored = { scope: 'de-it|A1|0', byLevel: { A1: { result: 'deck' as const, idioms: [idiom('a', 'A', 'a', 'A1', 't')] } } }

  it('are not read for even one frame once the pair, the levels or the try changed', () => {
    expect(answersOfScope(stored, 'de-it|A1|0')['A1']?.result).toBe('deck')
    expect(answersOfScope(stored, 'en-it|A1|0')).toEqual({})
    expect(answersOfScope(stored, 'de-it|A1|1')).toEqual({})
  })
})
