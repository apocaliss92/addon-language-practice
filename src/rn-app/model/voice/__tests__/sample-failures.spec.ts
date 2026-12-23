import { describe, expect, it } from 'vitest'
import { sampleFailuresAfter } from '../sample.js'

describe('the samples of the voice page that failed', () => {
  it('marks the row of a play the phone could not make, once', () => {
    expect(sampleFailuresAfter([], 'a', 'error')).toEqual(['a'])
    expect(sampleFailuresAfter(['a'], 'a', 'busy')).toEqual(['a'])
    expect(sampleFailuresAfter(['a'], 'b', 'error')).toEqual(['a', 'b'])
  })
  it('clears the row once its sample is heard or stopped, and leaves the others', () => {
    expect(sampleFailuresAfter(['a', 'b'], 'a', 'done')).toEqual(['b'])
    expect(sampleFailuresAfter(['a', 'b'], 'b', 'stopped')).toEqual(['a'])
  })
})
