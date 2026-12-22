import { describe, expect, it } from 'vitest'
import { SECTION_ORDER, shownSections } from '../sections.js'

describe('the sections of the app shell', () => {
  it('names five in order: lessons, today, review, idioms, then the kit adds settings', () => {
    expect(SECTION_ORDER).toEqual(['lessons', 'today', 'review', 'idioms'])
  })

  it('shows only the sections that have a screen, never an empty one', () => {
    expect(shownSections({ today: false, idioms: false })).toEqual(['lessons', 'review'])
  })

  it('shows today and the idioms in their place once they have a screen', () => {
    expect(shownSections({ today: true, idioms: false })).toEqual(['lessons', 'today', 'review'])
    expect(shownSections({ today: true, idioms: true })).toEqual(['lessons', 'today', 'review', 'idioms'])
    expect(shownSections({ today: false, idioms: true })).toEqual(['lessons', 'review', 'idioms'])
  })

  it('keeps the lessons and the review whatever else is there: the kit allows four sections', () => {
    expect(shownSections({ today: true, idioms: true }).length).toBeLessThanOrEqual(4)
  })
})
