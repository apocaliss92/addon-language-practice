import { describe, expect, it } from 'vitest'
import * as make from './make.js'
import { cardsMetIn } from '../review-words.js'

describe('cardsMetIn', () => {
  it('brings the card of each item an exercise names, as the card it is first learned as', () => {
    expect(cardsMetIn(make.choice('c', 'Which one is "cat"?', ['cane', 'gatto'], 1, ['gatto', 'cane']))).toEqual([{ id: 'gatto:recognise' }, { id: 'cane:recognise' }])
  })

  it('brings nothing for an exercise that names no item, whatever its text says', () => {
    expect(cardsMetIn(make.fill('f', 'Il ___ è sul tavolo.', ['libro']))).toEqual([])
  })
})
