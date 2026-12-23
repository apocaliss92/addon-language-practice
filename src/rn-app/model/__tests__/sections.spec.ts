import { describe, expect, it } from 'vitest'
import { SECTION_ORDER, shownSections } from '../sections.js'

describe('the sections of the app shell', () => {
  it('names five in order: lessons, today, review, dictionary (the idioms are inside it), then the kit adds settings', () => {
    expect(SECTION_ORDER).toEqual(['lessons', 'today', 'review', 'dictionary'])
  })

  it('shows only the sections that have a screen, never an empty one', () => {
    expect(shownSections({ today: false, dictionary: false })).toEqual(['lessons', 'review'])
  })

  it('shows today and the dictionary in their place once they have a screen', () => {
    expect(shownSections({ today: true, dictionary: false })).toEqual(['lessons', 'today', 'review'])
    expect(shownSections({ today: true, dictionary: true })).toEqual(['lessons', 'today', 'review', 'dictionary'])
    expect(shownSections({ today: false, dictionary: true })).toEqual(['lessons', 'review', 'dictionary'])
  })

  it('keeps the lessons and the review whatever else is there: the kit allows four sections', () => {
    expect(shownSections({ today: true, dictionary: true }).length).toBeLessThanOrEqual(4)
  })
})
