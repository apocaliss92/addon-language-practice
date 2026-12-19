import { describe, expect, it } from 'vitest'
import { formatBytes, percent } from '../format.js'

describe('formatBytes', () => {
  it('shows bytes, kilobytes and megabytes', () => {
    expect(formatBytes(900)).toBe('900 B')
    expect(formatBytes(3600)).toBe('3.5 KB')
    expect(formatBytes(1.5 * 1024 * 1024)).toBe('1.5 MB')
  })
})

describe('percent', () => {
  it('rounds a fraction to a whole per cent', () => {
    expect(percent(0.745)).toBe('75%')
    expect(percent(1)).toBe('100%')
  })
})
