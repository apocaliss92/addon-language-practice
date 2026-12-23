import { describe, expect, it } from 'vitest'
import * as make from './make.js'
import type { Mistakes } from '../../../shared/mistakes.js'
import type { Item } from '../../../shared/content-schema.js'
import { resultEntries, spokenFormOf, titleOf, type Learned } from '../result-entries.js'

const haus: Item = { id: 'haus', kind: 'word', pos: 'noun', term: 'Haus', meaning: 'casa', level: 'A1', gender: 'neuter', examples: [{ text: 'Das Haus ist alt.', translation: 'La casa è vecchia.' }] }
const learned: Learned = { language: 'de', itemOf: (id) => (id === 'haus' ? haus : undefined) }
const label = (g: string): string => `<${g}>`
const mistake = (wrong: string): Mistakes[string] => ({ wrong, at: '2026-12-23T10:00:00.000Z', day: '2026-12-23', last: '2026-12-23', rights: 0, wasOpen: false })

describe('the entries of the "to remember" list', () => {
  it('carries the wrong answer the learner gave, and nothing when none was kept', () => {
    const entries = resultEntries([make.choice('a', 'Ich fahre mit ___ Zug.', ['das', 'dem'], 1), make.choice('b', 'x ___', ['p', 'q'], 0)], { a: mistake('das') }, label, learned)
    expect(entries.map((e) => e.chosen)).toEqual(['das', null])
  })
  it('treats a closed mistake (empty wrong) as nothing chosen', () => {
    expect(resultEntries([make.choice('a', 'x ___', ['p', 'q'], 0)], { a: mistake('') }, label, learned)[0]?.chosen).toBeNull()
  })
  it('gives the phone the right sentence of a choice with a blank, the noun of a gender, the sentence of a fill', () => {
    expect(spokenFormOf(make.choice('c', 'Ich fahre mit ___ Zug.', ['das', 'dem'], 1), learned)).toBe('Ich fahre mit dem Zug.')
    expect(spokenFormOf(make.gender('g', 'Verspätung', 'feminine'), learned)).toBe('Verspätung')
    expect(spokenFormOf(make.fill('f', 'Ich fahre mit ___ Zug.', ['dem']), learned)).toBe('Ich fahre mit dem Zug.')
  })
  it('reads the right sentence of a translation', () => {
    expect(spokenFormOf(make.translate('t', 'Dov’è la stazione?', ['Wo ist der Bahnhof?']), learned)).toBe('Wo ist der Bahnhof?')
  })
  it('reads the right option of a choice that is a form of the item it tests, and nothing with no course', () => {
    const exercise = make.choice('c', 'Come si dice «casa»?', ['Zug', 'Haus'], 1, ['haus'])
    expect(spokenFormOf(exercise, learned)).toBe('Haus')
    expect(resultEntries([exercise], {}, label, learned)[0]?.speech).toBe('Haus')
    expect(spokenFormOf(exercise, { ...learned, language: null })).toBeNull()
  })
  it('has nothing to read for a choice without a blank (its prompt is in the learner language)', () => {
    expect(spokenFormOf(make.choice('c', 'Which one is "cat"?', ['cane', 'gatto'], 1), learned)).toBeNull()
  })
  it('titles a choice by its right option, a choice with a blank by the sentence, a listening by what was said', () => {
    expect(titleOf(make.choice('c', 'Which one is "cat"?', ['cane', 'gatto'], 1), label)).toBe('gatto')
    expect(titleOf(make.choice('c', 'Ich fahre mit ___ Zug.', ['das', 'dem'], 1), label)).toBe('Ich fahre mit dem Zug.')
    expect(titleOf(make.listening('l', 'Guten Abend!', ['Buonasera!', 'Arrivederci!'], 0), label)).toBe('Guten Abend!')
  })
})
