import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { EN, IT, translatorFor } from '../rn-app/i18n/index.js'

const CatalogFile = z.record(z.string(), z.string())
const keysOf = (file: string): string[] =>
  Object.keys(CatalogFile.parse(JSON.parse(readFileSync(new URL(`../../i18n/${file}`, import.meta.url), 'utf8')))).sort()

describe('catalogs', () => {
  it('the app has the same keys in English and Italian, and no empty string', () => {
    expect(Object.keys(IT.strings).sort()).toEqual(Object.keys(EN.strings).sort())
    for (const [key, value] of [...Object.entries(EN.strings), ...Object.entries(IT.strings)]) {
      expect(value.trim(), key).not.toBe('')
    }
  })

  it('keeps the same {{slots}} in both languages for every string', () => {
    const slots = (text: string): string[] => [...text.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1] ?? '').sort()
    for (const [key, english] of Object.entries(EN.strings)) {
      expect(slots(IT.strings[key] ?? ''), key).toEqual(slots(english))
    }
  })

  it('the addon catalog has the same keys in English and Italian', () => {
    expect(keysOf('it.json')).toEqual(keysOf('en.json'))
    expect(keysOf('en.json')).toEqual(
      expect.arrayContaining(['apps.languagePractice', 'events.reminder', 'manifest.language-practice.name']),
    )
  })

  it('translates in the viewer language and falls back to English for one it has no catalog for', () => {
    expect(translatorFor('it')('app.sections.review')).toBe('Ripasso')
    expect(translatorFor('de')('app.sections.review')).toBe('Review')
    expect(translatorFor('it')('player.progress', { n: 2, total: 5 })).toBe('2 di 5')
  })
})
