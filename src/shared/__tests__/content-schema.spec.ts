import { describe, expect, it } from 'vitest'
import {
  ContentModuleSchema,
  ExerciseSchema,
  PlacementTestSchema,
  coverageOf,
  moduleStats,
  type ContentModule,
} from '../content-schema.js'

const choice = {
  id: 'e1',
  type: 'choice',
  prompt: 'How do you say "water"?',
  options: ['acqua', 'pane', 'latte'],
  answer: 0,
} as const

function moduleWith(overrides: Partial<ContentModule> = {}): unknown {
  return {
    schemaVersion: 1,
    id: 'en-it-a1',
    from: 'en',
    to: 'it',
    level: 'A1',
    title: 'Italian A1',
    version: '1.0.0',
    source: 'authored',
    units: [
      {
        id: 'u1',
        title: 'Hello',
        lessons: [
          {
            id: 'u1-l1',
            title: 'Greetings',
            skill: 'speaking',
            topic: 'personal',
            grammar: 'essere (present)',
            words: [{ id: 'w1', term: 'ciao', meaning: 'hi', example: 'Ciao, sono Anna.' }],
            exercises: [choice],
          },
        ],
      },
    ],
    ...overrides,
  }
}

describe('ExerciseSchema', () => {
  it('accepts every exercise type', () => {
    const all = [
      choice,
      { id: 'e2', type: 'fill', prompt: 'Io ___ felice.', answers: ['sono'] },
      { id: 'e3', type: 'translate', prompt: 'I am happy', answers: ['io sono felice', 'sono felice'] },
      { id: 'e4', type: 'reorder', prompt: 'I drink water', words: ['acqua', 'io', 'bevo'], answer: ['io', 'bevo', 'acqua'] },
      { id: 'e5', type: 'listening', spoken: 'Buongiorno', answers: ['buongiorno'] },
      { id: 'e6', type: 'pronunciation', phrase: 'Piacere di conoscerti', meaning: 'Nice to meet you' },
    ]
    for (const e of all) expect(ExerciseSchema.safeParse(e).success, e.type).toBe(true)
  })

  it('rejects a choice whose answer index is not an option', () => {
    expect(ExerciseSchema.safeParse({ ...choice, answer: 3 }).success).toBe(false)
  })

  it('rejects a choice with duplicate options', () => {
    expect(ExerciseSchema.safeParse({ ...choice, options: ['acqua', 'acqua', 'latte'] }).success).toBe(false)
  })

  it('rejects a fill-in with no blank', () => {
    expect(ExerciseSchema.safeParse({ id: 'x', type: 'fill', prompt: 'Io sono felice.', answers: ['sono'] }).success).toBe(false)
  })

  it('rejects a reorder whose words are not the answer, in some order', () => {
    expect(
      ExerciseSchema.safeParse({ id: 'x', type: 'reorder', prompt: 'p', words: ['a', 'b'], answer: ['a', 'c'] }).success,
    ).toBe(false)
  })

  it('rejects an unknown type', () => {
    expect(ExerciseSchema.safeParse({ id: 'x', type: 'karaoke', prompt: 'p' }).success).toBe(false)
  })
})

describe('ContentModuleSchema', () => {
  it('accepts a well-formed module', () => {
    expect(ContentModuleSchema.safeParse(moduleWith()).success).toBe(true)
  })

  it('rejects an id that is not <from>-<to>-<level>', () => {
    expect(ContentModuleSchema.safeParse(moduleWith({ id: 'whatever' })).success).toBe(false)
  })

  it('rejects the same language on both sides', () => {
    expect(ContentModuleSchema.safeParse(moduleWith({ id: 'en-en-a1', to: 'en' })).success).toBe(false)
  })

  it('rejects duplicate exercise ids across the module', () => {
    const m = moduleWith()
    const parsed = ContentModuleSchema.parse(m)
    const lesson = parsed.units[0]?.lessons[0]
    expect(lesson).toBeDefined()
    const dup = { ...parsed, units: [{ ...parsed.units[0], lessons: [{ ...lesson, exercises: [choice, choice] }] }] }
    expect(ContentModuleSchema.safeParse(dup).success).toBe(false)
  })

  it('rejects a module with no lessons', () => {
    expect(ContentModuleSchema.safeParse(moduleWith({ units: [{ id: 'u1', title: 't', lessons: [] }] })).success).toBe(false)
  })
})

describe('coverageOf and moduleStats', () => {
  it('lists the variety cells a module fills', () => {
    const parsed = ContentModuleSchema.parse(moduleWith())
    expect(coverageOf(parsed)).toEqual([{ level: 'A1', skill: 'speaking', topic: 'personal', grammar: 'essere (present)' }])
  })

  it('counts units, lessons, exercises and words', () => {
    const parsed = ContentModuleSchema.parse(moduleWith())
    expect(moduleStats(parsed)).toEqual({ units: 1, lessons: 1, exercises: 1, words: 1 })
  })
})

describe('PlacementTestSchema', () => {
  it('needs items of known levels', () => {
    const ok = {
      schemaVersion: 1,
      id: 'en-it',
      from: 'en',
      to: 'it',
      items: [{ level: 'A1', exercise: choice }],
    }
    expect(PlacementTestSchema.safeParse(ok).success).toBe(true)
    expect(PlacementTestSchema.safeParse({ ...ok, items: [{ level: 'Z9', exercise: choice }] }).success).toBe(false)
  })
})
