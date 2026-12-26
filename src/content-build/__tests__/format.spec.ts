/** The corrections to the content format after its review (planning#1396, P2 step A). Each spec fails without its fix. */
import { describe, expect, it } from 'vitest'
import { CATALOG_MAX_BYTES, UNIT_MAX_BYTES, sizeFindings } from '../build.js'
import { sampleLock, sampleUnit } from '../../shared/content/__tests__/sample.js'
import type { Exercise } from '../../shared/content/exercise.js'
import type { LessonItem } from '../../shared/content/item.js'
import { build, codes, italian, severityOf, withExercise, withItems } from './helpers.js'

/** These specs add an item to the sample to test its fields; practising it is the authoring spec's business. */
const formatCodes = (findings: Parameters<typeof codes>[0]): string[] => codes(findings).filter((c) => c !== 'item-unpractised')
const FILL = 2
const REORDER = 5
const noun = (patch: Record<string, unknown>) => withItems((items) => items.map((i) => (i.id === 'hund' ? ({ ...i, ...patch } as LessonItem) : i)))
const fill = (prompt: string, answers: string[], full: string): ((e: Exercise) => Exercise) => (e) => (e.type === 'fill' ? { ...e, prompt, answers, full } : e)

describe('A1 answer-in-prompt', () => {
  it('only warns when the blank word also occurs elsewhere in the prompt', () => {
    const a = build({ unit: withExercise(FILL, fill('Ich habe einen Hund und du hast auch ___ Hund.', ['einen'], 'Ich habe einen Hund und du hast auch einen Hund.')) })
    expect(severityOf(a.findings, 'answer-in-prompt')).toBe('warning')
    const b = build({ unit: withExercise(FILL, fill('Ich warte auf dich und stehe ___.', ['auf'], 'Ich warte auf dich und stehe auf.')) })
    expect(severityOf(b.findings, 'answer-in-prompt')).toBe('warning')
    expect(a.failed).toBe(false)
  })

  it('does not fold accents: the answer è is not the word e', () => {
    const out = italian(FILL, fill('Anna e Luca. Lui ___ felice.', ['è'], 'Anna e Luca. Lui è felice.'))
    expect(codes(out.findings)).not.toContain('answer-in-prompt')
  })

  it('stays an error when the prompt shows the whole answer sentence', () => {
    const out = build({ unit: withExercise(4, (e) => (e.type === 'translate' ? { ...e, prompt: 'Il gatto dorme. Die Katze schläft.' } : e)) })
    expect(severityOf(out.findings, 'answer-in-prompt')).toBe('error')
  })
})

describe('A2 brands and places', () => {
  const prompt = (text: string) => build({ unit: withExercise(0, (e) => (e.type === 'choice' ? { ...e, prompt: text } : e)) }).findings
  it('lets countries, cities and nationalities through', () => {
    expect(codes(prompt('Ich komme aus Deutschland. Come si dice «cane»? Berlin, Monaco, Roma'))).not.toContain('real-name')
  })
  it('warns on a listed brand written with a capital, and only then', () => {
    expect(severityOf(prompt('Come si dice «cane» da Ikea?'), 'real-brand')).toBe('warning')
    expect(codes(prompt('Come si dice «cane»? ikea, apple, Apple, Monaco'))).not.toContain('real-brand')
  })
})

describe('A3 reorder orders are tile sequences', () => {
  it('accepts a second order whose first tile differs only by its capital', () => {
    const unit = withExercise(REORDER, (e) => (e.type === 'reorder' ? { ...e, words: ['bellt', 'heute', 'Hund'], answer: ['Hund', 'bellt', 'heute'], orders: [['Heute', 'bellt', 'hund']], prompt: 'Il cane abbaia oggi.' } : e))
    expect(codes(build({ unit }).findings)).toEqual([])
  })
  it('lets a tile hold several words, in a second order', () => {
    const unit = withExercise(REORDER, (e) => (e.type === 'reorder' ? { ...e, words: ['schläft', 'Der Hund', 'heute'], answer: ['Der Hund', 'schläft', 'heute'], orders: [['Heute', 'schläft', 'der Hund']] } : e))
    expect(codes(build({ unit }).findings)).toEqual([])
  })
  it('still refuses an order that is another set of tiles, and one that repeats the answer', () => {
    expect(codes(build({ unit: withExercise(REORDER, (e) => (e.type === 'reorder' ? { ...e, orders: [['Der', 'Hund', 'bellt']] } : e)) }).findings)).toContain('schema')
    expect(codes(build({ unit: withExercise(REORDER, (e) => (e.type === 'reorder' ? { ...e, orders: [['der', 'hund', 'schläft']] } : e)) }).findings)).toContain('reorder-order')
  })
})

describe('A4 Sie and sie', () => {
  it('a distinct entry equal to the typed text, capitals included, is wrong; a choice of Sie and sie is valid', () => {
    const unit = withExercise(0, (e) => (e.type === 'choice' ? { ...e, prompt: 'Der Hund: quale significa «Lei» (formale)?', options: ['Sie', 'sie', 'du'], answer: 0, distinct: ['sie'] } : e))
    expect(codes(build({ unit }).findings)).toEqual([])
    const bare = withExercise(0, (e) => (e.type === 'choice' ? { ...e, prompt: 'Der Hund: quale significa «Lei» (formale)?', options: ['Sie', 'sie', 'du'], answer: 0 } : e))
    expect(codes(build({ unit: bare }).findings)).toContain('distractor-accepted')
  })
})

describe('B5 strict objects', () => {
  it('names a misspelled optional key', () => {
    const exercise = build({ unit: withExercise(FILL, (e) => ({ ...e, strictAcents: true })) })
    expect(exercise.findings.find((f) => f.code === 'schema')?.message).toContain('strictAcents')
    const item = build({ unit: noun({ ilustrable: true }) })
    expect(item.findings.find((f) => f.code === 'schema')?.message).toContain('ilustrable')
    const lesson = sampleUnit()
    expect(build({ unit: { ...lesson, reviw: {} } }).findings.find((f) => f.code === 'schema')?.message).toContain('reviw')
  })
})

describe('B6 dictation', () => {
  it('refuses a dictation whose spoken text is not an accepted answer', () => {
    const out = build({ unit: withExercise(7, (e) => (e.type === 'dictation' ? { ...e, answers: ['Die Katze ist gross.'] } : e)) })
    expect(codes(out.findings)).toContain('dictation-spoken')
  })
})

describe('B7 the first lock', () => {
  it('is an error to have content and no lock, with the one command that creates it', () => {
    const out = build({ noLock: true })
    const found = out.findings.find((f) => f.code === 'lock-missing')
    expect(found?.severity).toBe('error')
    expect(found?.message).toContain('npm run content:lock -- --pair it-de --first')
  })
})

describe('B8 sizes', () => {
  it('lets a B2 unit of 75 items through: 95 kB is under the limit, and the limit is 110,000 bytes', () => {
    const b2 = withExercise(0, (e) => ({ ...e, explanation: 'x'.repeat(95_000) }))
    expect(codes(build({ unit: b2 }).findings)).not.toContain('unit-size')
    expect(UNIT_MAX_BYTES).toBe(110_000)
  })

  it('refuses a unit over 110 kB without telling the author to split it, and a catalog over 100 KB', () => {
    const huge = withExercise(0, (e) => ({ ...e, explanation: 'x'.repeat(UNIT_MAX_BYTES) }))
    const found = build({ unit: huge }).findings.find((f) => f.code === 'unit-size')
    expect(found?.severity).toBe('error')
    expect(found?.message).toContain('over the 110000 bytes a unit may take')
    expect(found?.message).toContain('a unit is not split')
    const catalog = build().catalog
    const level = catalog.levels[0]
    if (level === undefined) throw new Error('level')
    const unit = level.units[0]
    if (unit === undefined) throw new Error('unit')
    const many = { ...catalog, levels: Array.from({ length: 1 + Math.ceil(CATALOG_MAX_BYTES / 200) }, () => level) }
    expect(codes(sizeFindings(many))).toContain('catalog-size')
    expect(codes(sizeFindings(catalog))).toEqual([])
  })
})

describe('B9 id formats', () => {
  it('wants a word id to be its lemma, with a sense only after another sense', () => {
    const wrong = build({ unit: noun({ id: 'dog' }), lock: { ...sampleLock(), items: { ...sampleLock().items, dog: { term: 'Hund' } } } })
    expect(codes(wrong.findings)).toContain('item-id-format')
    const sense = withItems((items) => [...items, { ...(items[0] as LessonItem), id: 'hund-tier', meaning: 'cane (animale)' }])
    expect(codes(build({ unit: sense }).findings)).not.toContain('item-id-format')
    const twice = withItems((items) => [...items, { ...(items[0] as LessonItem), id: 'hund', meaning: 'cane (animale)' }])
    expect(codes(build({ unit: twice }).findings)).toContain('duplicate-id')
  })
  it('wants an exercise id to start with its lesson id, and a placement id with placement-', () => {
    expect(codes(build({ unit: withExercise(0, (e) => ({ ...e, id: 'wahl' })) }).findings)).toContain('exercise-id-format')
    const placement = { schemaVersion: 2, pair: 'it-de', items: [{ level: 'A1', exercise: { id: 'haus', items: [], skill: 'reading', activity: 'cards', explanation: 'x', type: 'choice', prompt: 'Quale significa «casa»?', options: ['Haus', 'Hund'], answer: 0 } }] }
    expect(codes(build({ placement }).findings)).toContain('exercise-id-format')
  })
})

describe('B10 strictAccents', () => {
  it('warns where the language gives it no effect (German), not where accents count', () => {
    expect(severityOf(build({ unit: withExercise(FILL, (e) => ({ ...e, strictAccents: true })) }).findings, 'strict-accents-no-effect')).toBe('warning')
    expect(codes(italian(FILL, (e) => ({ ...e, strictAccents: true })).findings)).not.toContain('strict-accents-no-effect')
  })
})

describe('B11 one schema error is reported once', () => {
  it('does not add lock-lost, unit-missing or an unknown item to the schema error', () => {
    const out = build({ unit: { ...sampleUnit(), lessons: [{ id: 'hund-und-katze' }] } })
    expect(out.findings.every((f) => f.code === 'schema')).toBe(true)
  })
})

describe('C12 plural-only nouns', () => {
  const eltern = { kind: 'word', pos: 'noun', id: 'eltern', term: 'Eltern', meaning: 'genitori', level: 'A1', pluralOnly: true, examples: [{ text: 'Meine Eltern sind nett.', translation: 'I miei genitori sono simpatici.' }] } as LessonItem
  const unit = (extra: Record<string, unknown> = {}) => withItems((items) => [...items, { ...eltern, ...extra } as LessonItem])
  const lock = { ...sampleLock(), items: { ...sampleLock().items, eltern: { term: 'Eltern' } } }
  it('has no gender and no plural form, and is valid', () => {
    expect(formatCodes(build({ unit: unit(), lock }).findings)).toEqual([])
    expect(codes(build({ unit: unit({ gender: 'masculine' }), lock }).findings)).toContain('noun-plural-only')
    expect(codes(build({ unit: unit({ plural: 'Eltern' }), lock }).findings)).toContain('schema')
  })
  it('cannot be asked for its gender', () => {
    const asked = withExercise(8, (e) => (e.type === 'gender' ? { ...e, items: ['eltern'], noun: 'Eltern', answer: 'masculine' } : e))
    const lesson = asked.lessons[0]
    if (lesson === undefined) throw new Error('lesson')
    const both = { ...asked, lessons: [{ ...lesson, items: [...lesson.items, eltern] }] }
    expect(codes(build({ unit: both, lock }).findings)).toContain('gender-exercise')
  })
})

describe('C13 two accepted genders', () => {
  const joghurt = { kind: 'word', pos: 'noun', id: 'joghurt', term: 'Joghurt', meaning: 'yogurt', level: 'A1', gender: 'masculine', alsoGender: 'neuter', plural: 'Joghurts', examples: [{ text: 'Der Joghurt ist gut.', translation: 'Lo yogurt è buono.' }] } as LessonItem
  const lock = { ...sampleLock(), items: { ...sampleLock().items, joghurt: { term: 'Joghurt' } } }
  const unit = (exercise: Record<string, unknown>) => {
    const u = withExercise(8, (e) => (e.type === 'gender' ? ({ ...e, items: ['joghurt'], noun: 'Joghurt', ...exercise } as Exercise) : e))
    const lesson = u.lessons[0]
    if (lesson === undefined) throw new Error('lesson')
    return { ...u, lessons: [{ ...lesson, items: [...lesson.items, joghurt] }] }
  }
  it('asks for both, and refuses an exercise that accepts only one', () => {
    expect(codes(build({ unit: unit({ answer: 'masculine', alsoAnswer: 'neuter' }), lock }).findings)).toEqual([])
    expect(codes(build({ unit: unit({ answer: 'masculine' }), lock }).findings)).toContain('gender-exercise')
  })
})

describe('C14 article override', () => {
  it('accepts an article the language writes, refuses one it does not', () => {
    expect(codes(build({ unit: noun({ article: 'der' }) }).findings)).toEqual([])
    expect(codes(build({ unit: noun({ article: 'lo' }) }).findings)).toContain('noun-article')
  })
})

describe('C15 optional fields', () => {
  it('takes a genitive, a reflexive flag, irregular present forms by the profile persons, comparative and superlative', () => {
    const verb = (patch: Record<string, unknown>) => withItems((items) => items.map((i) => (i.id === 'aufstehen' ? ({ ...i, ...patch } as LessonItem) : i)))
    expect(codes(build({ unit: noun({ genitive: 'Hundes' }) }).findings)).toEqual([])
    expect(codes(build({ unit: verb({ reflexive: true, present: { du: 'stehst auf', er: 'steht auf' } }) }).findings)).toEqual([])
    expect(codes(build({ unit: verb({ present: { tu: 'stehst auf' } }) }).findings)).toContain('verb-present-person')
    const adjective = { kind: 'word', pos: 'adjective', id: 'gross', term: 'groß', meaning: 'grande', level: 'A1', comparative: 'größer', superlative: 'am größten', examples: [{ text: 'Der Hund ist groß.', translation: 'Il cane è grande.' }] } as LessonItem
    const unit = withItems((items) => [...items, adjective])
    expect(formatCodes(build({ unit, lock: { ...sampleLock(), items: { ...sampleLock().items, gross: { term: 'groß' } } } }).findings)).toEqual([])
    expect(codes(build({ unit: withItems((items) => [...items, { ...adjective, gender: 'masculine' } as LessonItem]) }).findings)).toContain('schema')
  })
})

describe('C16 governs is a closed set of the profile', () => {
  it('takes a German case and a preposition, refuses free text and a case the language lacks', () => {
    const verb = (governs: unknown) => withItems((items) => items.map((i) => (i.id === 'aufstehen' ? ({ ...i, governs } as LessonItem) : i)))
    expect(codes(build({ unit: verb({ case: 'dative', preposition: 'mit' }) }).findings)).toEqual([])
    expect(codes(build({ unit: verb('mit + Dativ') }).findings)).toContain('schema')
    expect(codes(build({ unit: verb({ case: 'nominative' }) }).findings)).toContain('governs-case')
  })
})

describe('the sample unit stays valid', () => {
  it('has no finding', () => {
    expect(build({ unit: sampleUnit() }).findings).toEqual([])
  })
})
