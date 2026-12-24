import { describe, expect, it } from 'vitest'
import type { CatalogStories } from '../../../shared/content-schema.js'
import type { UnitRef } from '../../model/downloads.js'
import { storiesOfUnits } from '../../use-story-shelf.js'

const file = (id: string, after: string): CatalogStories['files'][number] => ({ id, after, level: 'A1', bytes: 1, hash: `hash-${id}` })
const LISTED: CatalogStories = { pair: 'it-de', index: { bytes: 1, hash: 'i' }, files: [file('der-hund', 'tiere'), file('die-reise', 'reisen')] }
const LEVEL: UnitRef['entry'] = { pair: 'it-de', from: 'it', to: 'de', level: 'A1', title: 'A1', version: '1', index: { bytes: 1, hash: 'i' }, units: [], idioms: null }
const unit = (id: string): UnitRef => ({ entry: LEVEL, id, title: id, bytes: 1, hash: `unit-${id}` })

describe('the stories kept with the units', () => {
  it('are those placed after a unit that is on the phone', () => {
    const refs = [unit('tiere'), unit('reisen')]
    expect(storiesOfUnits(LISTED, refs, new Set())).toEqual([])
    expect(storiesOfUnits(LISTED, refs, new Set(['unit-tiere'])).map((f) => f.id)).toEqual(['der-hund'])
  })
})
