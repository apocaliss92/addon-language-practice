import { createElement } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from '../../test-kit/render.js'
import { host, resetHost } from '../../test-kit/viewer-kit.js'
import type { Lesson } from '../../../shared/content-schema.js'
import { LessonResult } from '../LessonResult.js'

vi.mock('react', async (original) => (await import('../../test-kit/hooks.js')).reactWithTestHooks(original))
vi.mock('../../practice.js', async () => ({ usePractice: (await import('../../test-kit/world.js')).practiceOfWorld }))
vi.mock('../../voice/ListenButton.js', () => ({ ListenButton: 'ListenButton' }))
vi.mock('../../voice/use-learned.js', () => ({ useLearned: () => new Set<string>() }))

const LESSON: Lesson = { id: 'l1', title: 'Al bar', canDo: 'So ordinare un caffè.', topic: 'public', grammar: 'articoli', intro: { text: 'Al bar si ordina così.', examples: [] }, items: [], exercises: [] }

/** The three numbers under the title, as one line each: the number and what it counts. */
function stats(words: number, right: number, wrong: number): string {
  const screen = render(
    createElement(LessonResult, { lesson: LESSON, result: { total: right + wrong, right, wrong, skipped: 0, review: [] }, words, score: null, recovered: 0, passed: 0, mistakes: {}, next: null, saving: null, onBack: () => undefined, onDone: () => undefined, onNext: () => undefined }),
  )
  return screen.text()
}

describe('the numbers at the end of a lesson', () => {
  beforeEach(() => resetHost())

  it('are said in the singular for one, in Italian', () => {
    const one = stats(1, 1, 1)
    expect(one).toContain('parola nuova')
    expect(one).toContain('risposta giusta')
    expect(one).toContain('errore')
    expect(one).not.toMatch(/parole nuove|risposte giuste|errori/)
    const more = stats(2, 0, 5)
    expect(more).toContain('parole nuove')
    expect(more).toContain('risposte giuste')
    expect(more).toContain('errori')
    expect(more).not.toMatch(/parola nuova|risposta giusta/)
  })

  it('and in English', () => {
    host.language = 'en'
    const one = stats(1, 1, 1)
    expect(one).toMatch(/new word(?!s)/)
    expect(one).toMatch(/right answer(?!s)/)
    expect(one).toMatch(/mistake(?!s)/)
    expect(stats(3, 2, 0)).toMatch(/new words[\s\S]*right answers[\s\S]*mistakes/)
  })
})
