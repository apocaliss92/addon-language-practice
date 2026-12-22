import { describe, expect, it } from 'vitest'
import { percent } from '../format.js'

describe('percent', () => {
  it('rounds a fraction to a whole per cent', () => {
    expect(percent(0.745)).toBe('75%')
    expect(percent(1)).toBe('100%')
  })
})
