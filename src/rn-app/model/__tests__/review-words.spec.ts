import { describe, expect, it } from 'vitest'
import type { Exercise, Word } from '../../../shared/content-schema.js'
import { wordsMetIn } from '../review-words.js'

const words: readonly Word[] = [
  { id: 'cane', term: 'cane', meaning: 'dog' },
  { id: 'gatto', term: 'gatto', meaning: 'cat' },
  { id: 'libro', term: 'libro', meaning: 'book' },
]

describe('wordsMetIn', () => {
  it('returns the words an exercise practised, by the word or its meaning, whole words only', () => {
    const choice: Exercise = { id: 'c', type: 'choice', prompt: 'Which one is "cat"?', options: ['cane', 'topo'], answer: 0 }
    expect(wordsMetIn(choice, words).map((w) => w.id)).toEqual(['cane', 'gatto'])
    const fill: Exercise = { id: 'f', type: 'fill', prompt: 'Il ___ è sul tavolo.', answers: ['libro'] }
    expect(wordsMetIn(fill, words).map((w) => w.id)).toEqual(['libro'])
    const near: Exercise = { id: 'n', type: 'fill', prompt: 'I ___ catalogs.', answers: ['gattonero'] }
    expect(wordsMetIn(near, words)).toEqual([])
  })
})
