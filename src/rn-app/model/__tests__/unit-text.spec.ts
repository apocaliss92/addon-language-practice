import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { EN } from '../../i18n/en.js'
import { IT } from '../../i18n/it.js'
import { createTranslate } from '../../i18n/translate.js'
import { lessonSubtitle } from '../../path/unit-text.js'
import { UnitFileSchema } from '../../../shared/content-schema.js'
import type { LessonRow } from '../path.js'

const unit = UnitFileSchema.parse(JSON.parse(readFileSync(new URL('../../../../content/it-de/a1/kennenlernen.json', import.meta.url), 'utf8')))
const first = unit.lessons[0]
if (first === undefined) throw new Error('the pilot unit has no lessons')
const row = (state: LessonRow['state'], total: number): LessonRow => ({ lesson: first, state, done: 0, total, score: null })

describe('the line under a lesson', () => {
  it('says how many exercises a lesson not started holds, never its topic', () => {
    expect(lessonSubtitle(createTranslate(IT, EN), row('open', 13))).toBe('13 esercizi · circa 5 min')
    expect(lessonSubtitle(createTranslate(EN, EN), row('next', 1))).toBe('1 exercise · about 1 min')
  })
})
