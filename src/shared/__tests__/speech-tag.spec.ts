import { describe, expect, it } from 'vitest'
import { LANGUAGES } from '../content/common.js'
import { profileOf } from '../languages/index.js'

describe('the language tag the phone speaks and listens in', () => {
  it('is a BCP 47 tag with a region, for every language a course can teach', () => {
    for (const language of LANGUAGES) expect(profileOf(language).speechTag).toMatch(/^[a-z]{2}-[A-Z]{2}$/)
  })

  it('begins with the language itself', () => {
    for (const language of LANGUAGES) expect(profileOf(language).speechTag.startsWith(`${language}-`)).toBe(true)
  })
})
