import { describe, expect, it } from 'vitest'
import * as make from './make.js'
import type { Mistakes } from '../../../shared/mistakes.js'
import { resultEntries, spokenFormOf } from '../result-entries.js'

const mistake = (wrong: string): Mistakes[string] => ({ wrong, at: '2026-12-23T10:00:00.000Z', day: '2026-12-23', last: '2026-12-23', rights: 0, wasOpen: false })

describe('the entries of the "to remember" list', () => {
  it('carries the wrong answer the learner gave, and nothing when none was kept', () => {
    const entries = resultEntries([make.choice('a', 'Ich fahre mit ___ Zug.', ['das', 'dem'], 1), make.choice('b', 'x ___', ['p', 'q'], 0)], { a: mistake('das') })
    expect(entries.map((e) => e.chosen)).toEqual(['das', null])
  })
  it('treats a closed mistake (empty wrong) as nothing chosen', () => {
    expect(resultEntries([make.choice('a', 'x ___', ['p', 'q'], 0)], { a: mistake('') })[0]?.chosen).toBeNull()
  })
  it('gives the phone the right sentence of a choice with a blank, the noun of a gender, the sentence of a fill', () => {
    expect(spokenFormOf(make.choice('c', 'Ich fahre mit ___ Zug.', ['das', 'dem'], 1))).toBe('Ich fahre mit dem Zug.')
    expect(spokenFormOf(make.gender('g', 'Verspätung', 'feminine'))).toBe('Verspätung')
    expect(spokenFormOf(make.fill('f', 'Ich fahre mit ___ Zug.', ['dem']))).toBe('Ich fahre mit dem Zug.')
  })
  it('has nothing to read for a choice without a blank (its prompt is in the learner language)', () => {
    expect(spokenFormOf(make.choice('c', 'Which one is "cat"?', ['cane', 'gatto'], 1))).toBeNull()
  })
})
