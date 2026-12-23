import { describe, expect, it } from 'vitest'
import { minutesFor } from '../lesson-minutes.js'

describe('how long exercises take', () => {
  it('follows the pace of the ten-minute review (28 exercises)', () => {
    expect(minutesFor(28)).toBe(10)
    expect(minutesFor(14)).toBe(5)
  })
  it('is never less than a minute', () => {
    expect(minutesFor(0)).toBe(1)
    expect(minutesFor(1)).toBe(1)
  })
})
