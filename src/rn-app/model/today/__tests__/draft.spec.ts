import { describe, expect, it } from 'vitest'
import { isDirty } from '../draft.js'

const SAVED = { minutes: 10, activities: ['cards', 'writing'] } as const

describe('isDirty', () => {
  it('is clean with no draft, or one equal to what is saved (in any order)', () => {
    expect(isDirty(null, SAVED)).toBe(false)
    expect(isDirty({ minutes: 10, activities: ['writing', 'cards'] }, SAVED)).toBe(false)
  })
  it('is dirty when the length or the activities differ', () => {
    expect(isDirty({ minutes: 15, activities: ['cards', 'writing'] }, SAVED)).toBe(true)
    expect(isDirty({ minutes: 10, activities: ['cards'] }, SAVED)).toBe(true)
    expect(isDirty({ minutes: 10, activities: ['cards', 'reading'] }, SAVED)).toBe(true)
  })
})
