/** The schema corrections of the format review: strict objects, reorder tiles, noun and verb fields, the profile rules. */
import { describe, expect, it } from 'vitest'
import { ExerciseSchema } from '../exercise.js'
import { ItemSchema, type Noun } from '../item.js'
import { lemmaSlug, wordIdMatches } from '../id-format.js'
import { articleOf, facetsOf, profileOf, shownTerm, withArticle } from '../../languages/index.js'
import { sampleUnit } from './sample.js'

const lesson = () => {
  const l = sampleUnit().lessons[0]
  if (l === undefined) throw new Error('lesson')
  return l
}
const base = { kind: 'word', pos: 'noun', level: 'A1', meaning: 'm', examples: [{ text: 'a', translation: 'b' }] }
const noun = (patch: Record<string, unknown>): Noun => {
  const parsed = ItemSchema.parse({ ...base, id: 'x', term: 'X', plural: 'Xe', ...patch })
  if (parsed.kind !== 'word' || parsed.pos !== 'noun') throw new Error('noun')
  return parsed
}

describe('strict objects', () => {
  it('refuses an unknown key on an item, an exercise, an example and a pair', () => {
    expect(ItemSchema.safeParse({ ...base, id: 'x', term: 'X', ilustrable: true }).success).toBe(false)
    const reorder = lesson().exercises.find((e) => e.type === 'reorder')
    expect(ExerciseSchema.safeParse({ ...reorder, strictAcents: true }).success).toBe(false)
    expect(ItemSchema.safeParse({ ...base, id: 'x', term: 'X', examples: [{ text: 'a', translation: 'b', note: 'c' }] }).success).toBe(false)
  })
})

describe('reorder orders', () => {
  const reorder = () => {
    const e = lesson().exercises.find((x) => x.type === 'reorder')
    if (e === undefined) throw new Error('reorder')
    return e
  }
  it('are tile sequences compared without case', () => {
    expect(ExerciseSchema.safeParse({ ...reorder(), words: ['gehe', 'heute', 'Ich'], answer: ['Ich', 'gehe', 'heute'], orders: [['Heute', 'gehe', 'ich']] }).success).toBe(true)
    expect(ExerciseSchema.safeParse({ ...reorder(), orders: ['Der Hund schläft'] }).success).toBe(false)
  })
})

describe('plural-only, two genders, genders of the exercise', () => {
  it('a plural-only noun carries no plural form, and alsoGender needs a different gender', () => {
    expect(ItemSchema.safeParse({ ...base, id: 'eltern', term: 'Eltern', pluralOnly: true }).success).toBe(true)
    expect(ItemSchema.safeParse({ ...base, id: 'eltern', term: 'Eltern', pluralOnly: true, plural: 'Eltern' }).success).toBe(false)
    expect(ItemSchema.safeParse({ ...base, id: 'j', term: 'Joghurt', gender: 'masculine', alsoGender: 'masculine' }).success).toBe(false)
    expect(ItemSchema.safeParse({ ...base, id: 'j', term: 'Joghurt', alsoGender: 'neuter' }).success).toBe(false)
  })
})

describe('the article shown with a noun', () => {
  const it_ = profileOf('it')
  it('follows the Italian rule: l\' before a vowel, lo before s+consonant or z, il and la otherwise', () => {
    const shown = (term: string, gender: 'masculine' | 'feminine') => shownTerm(it_, noun({ term, gender }))
    expect(shown('acqua', 'feminine')).toBe("l'acqua")
    expect(shown('anno', 'masculine')).toBe("l'anno")
    expect(shown('zio', 'masculine')).toBe('lo zio')
    expect(shown('studente', 'masculine')).toBe('lo studente')
    expect(shown('caffè', 'masculine')).toBe('il caffè')
    expect(shown('stazione', 'feminine')).toBe('la stazione')
  })
  it('an override on the noun wins, and a plural-only noun takes the plural article of the language', () => {
    expect(articleOf(it_, noun({ term: 'psicologo', gender: 'masculine', article: 'lo' }))).toBe('lo')
    expect(articleOf(profileOf('de'), noun({ term: 'Eltern', pluralOnly: true, plural: undefined }))).toBe('die')
    expect(articleOf(profileOf('de'), noun({ term: 'Hund', gender: 'masculine' }))).toBe('der')
    expect(withArticle("l'", 'acqua')).toBe("l'acqua")
    expect(withArticle('der', 'Hund')).toBe('der Hund')
  })
})

describe('card facets', () => {
  it('a plural-only noun has neither a gender nor a plural card; a regular noun has both', () => {
    const de = profileOf('de')
    expect(facetsOf(de, noun({ term: 'Eltern', pluralOnly: true, plural: undefined }))).toEqual(['recognise', 'produce'])
    expect(facetsOf(de, noun({ term: 'Hund', gender: 'masculine' }))).toEqual(['recognise', 'produce', 'gender', 'plural'])
    expect(facetsOf(profileOf('en'), noun({ term: 'dog' }))).toEqual(['recognise', 'produce', 'plural'])
  })
})

describe('id formats', () => {
  it('slugs a lemma and tells a bare id from a sense', () => {
    expect(lemmaSlug('Brötchen')).toBe('broetchen')
    expect(lemmaSlug('caffè')).toBe('caffe')
    expect(lemmaSlug('Guten Morgen')).toBe('guten-morgen')
    expect(wordIdMatches('bank-geld', 'Bank')).toBe(true)
    expect(wordIdMatches('banca', 'Bank')).toBe(false)
  })
})
