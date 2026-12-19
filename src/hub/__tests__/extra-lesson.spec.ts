import { describe, expect, it } from 'vitest'
import { buildExtraLessonPrompt, parseExtraLesson, extraLessonFailure } from '../extra-lesson.js'

const REQUEST = { from: 'en', to: 'it', level: 'A2', topic: 'public' } as const

describe('buildExtraLessonPrompt', () => {
  it('names the pair, the level and the topic and demands JSON only', () => {
    const { system, prompt } = buildExtraLessonPrompt(REQUEST)
    expect(prompt).toContain('A2')
    expect(prompt).toContain('public')
    expect(`${system} ${prompt}`).toMatch(/json/i)
  })
})

describe('parseExtraLesson', () => {
  const good = [
    { type: 'choice', prompt: 'Which is "bread"?', options: ['pane', 'latte'], answer: 0 },
    { type: 'fill', prompt: 'Io ___ stanco.', answers: ['sono'] },
  ]

  it('accepts a JSON array, also inside a code fence, and gives every exercise an id', () => {
    for (const text of [JSON.stringify(good), '```json\n' + JSON.stringify(good) + '\n```']) {
      const lesson = parseExtraLesson(text, 'x1')
      expect(lesson.ok).toBe(true)
      if (lesson.ok) expect(lesson.exercises.map((e) => e.id)).toEqual(['x1-1', 'x1-2'])
    }
  })

  it('drops an exercise the schema refuses and keeps the rest', () => {
    const lesson = parseExtraLesson(JSON.stringify([...good, { type: 'choice', prompt: 'p', options: ['a', 'b'], answer: 5 }]), 'x2')
    expect(lesson.ok && lesson.exercises).toHaveLength(2)
  })

  it('fails when nothing usable is left, with a reason', () => {
    const lesson = parseExtraLesson('not json at all', 'x3')
    expect(lesson).toEqual({ ok: false, reason: 'unreadable' })
    expect(parseExtraLesson('[]', 'x3')).toEqual({ ok: false, reason: 'empty' })
  })
})

describe('extraLessonFailure', () => {
  it('turns a model error code into a reason the screen can show', () => {
    expect(extraLessonFailure('no-profile')).toBe('no-model')
    expect(extraLessonFailure('unavailable')).toBe('no-model')
    expect(extraLessonFailure('timeout')).toBe('failed')
  })
})
