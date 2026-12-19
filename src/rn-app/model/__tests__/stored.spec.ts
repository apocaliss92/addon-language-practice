import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { activePair, pairOf, parseStored, reminderTimes } from '../stored.js'

const Schema = z.object({ n: z.number() })

describe('parseStored', () => {
  it('is null for nothing, for broken JSON and for a shape the schema refuses', () => {
    expect(parseStored(Schema, null)).toBeNull()
    expect(parseStored(Schema, '{not json')).toBeNull()
    expect(parseStored(Schema, '{"n":"x"}')).toBeNull()
  })
  it('returns the value when it fits', () => {
    expect(parseStored(Schema, '{"n":3}')).toEqual({ n: 3 })
  })
})

describe('pairs', () => {
  it('names a pair <from>-<to>', () => {
    expect(pairOf({ from: 'en', to: 'it' })).toBe('en-it')
  })
  it('keeps the chosen pair while it is downloaded, else the first downloaded one, else null', () => {
    expect(activePair('en-it', ['de-it', 'en-it'])).toBe('en-it')
    expect(activePair('en-de', ['de-it', 'en-it'])).toBe('de-it')
    expect(activePair(null, ['en-it'])).toBe('en-it')
    expect(activePair('en-it', [])).toBeNull()
  })
})

describe('reminderTimes', () => {
  it('offers every half hour of the day as HH:MM', () => {
    const times = reminderTimes()
    expect(times).toHaveLength(48)
    expect(times[0]).toBe('00:00')
    expect(times[19]).toBe('09:30')
    expect(times[47]).toBe('23:30')
  })
})
