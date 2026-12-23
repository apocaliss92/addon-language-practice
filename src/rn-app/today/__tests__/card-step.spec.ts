import { createElement } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fire, render } from '../../test-kit/render.js'
import { friend, resetWorld } from '../../test-kit/world.js'
import type { CardView } from '../../model/level-flow.js'
import { CardStep } from '../CardStep.js'

vi.mock('react', async (original) => (await import('../../test-kit/hooks.js')).reactWithTestHooks(original))
vi.mock('../../practice.js', async () => ({ usePractice: (await import('../../test-kit/world.js')).practiceOfWorld }))
vi.mock('../../voice/ListenButton.js', () => ({ ListenButton: 'ListenButton', ListenLine: ({ children }: { readonly children: unknown }) => children }))

const card = (id: string, term: string, meaning: string): CardView => ({ item: { id, kind: 'phrase', term, meaning, level: 'A1', examples: [] }, language: 'de' })
const draw = (view: CardView, onSources: () => void = () => undefined): ReturnType<typeof render> => render(createElement(CardStep, { card: view, group: 'free', intervals: null, saving: null, onRate: () => undefined, onSources }))

describe('a review card', () => {
  beforeEach(() => {
    resetWorld()
  })

  it('warns of the false friend of its word on the back only: the front would give the answer away', async () => {
    resetWorld().dictionary.falseFriends.mockResolvedValue([friend()])
    const screen = draw(card('kalt', 'kalt', 'freddo'))
    await screen.settle()
    expect(screen.find('card-front')).not.toBeNull()
    expect(screen.find('card-false-friend')).toBeNull()
    fire(screen.get('card-show'), 'onPress')
    screen.flush()
    expect(screen.find('card-back')).not.toBeNull()
    expect(screen.get('card-false-friend').props['accessibilityRole']).toBe('alert')
  })

  it('has no warning for a word that is no false friend', async () => {
    resetWorld().dictionary.falseFriends.mockResolvedValue([friend()])
    const screen = draw(card('hund', 'Hund', 'cane'))
    await screen.settle()
    fire(screen.get('card-show'), 'onPress')
    screen.flush()
    expect(screen.find('card-false-friend')).toBeNull()
  })

  it('says the label of the source in the language of the screen on the card of a dictionary word, and leaves a lesson meaning as written', async () => {
    resetWorld()
    const kept = draw(card('wd.de.bouillon.k3x9ab2', 'Bouillon', 'brodo (dated)'))
    await kept.settle()
    expect(kept.get('card-meaning').children).toEqual(['brodo (antiquato)'])
    const lesson = draw(card('sie', 'Sie', 'Lei (dated)'))
    expect(lesson.get('card-meaning').children).toEqual(['Lei (dated)'])
  })

  it('credits the source under the back of a dictionary word and leads to the sources; the front and a lesson card have no credit', async () => {
    resetWorld()
    const onSources = vi.fn()
    const kept = draw(card('wd.de.bouillon.k3x9ab2', 'Bouillon', 'brodo'), onSources)
    await kept.settle()
    expect(kept.find('dictionary-credit')).toBeNull()
    fire(kept.get('card-show'), 'onPress')
    kept.flush()
    expect(kept.get('dictionary-credit').children.join('')).toContain('WikDict')
    fire(kept.get('dictionary-sources'), 'onPress')
    expect(onSources).toHaveBeenCalledTimes(1)

    const lesson = draw(card('hund', 'Hund', 'cane'))
    fire(lesson.get('card-show'), 'onPress')
    lesson.flush()
    expect(lesson.find('dictionary-credit')).toBeNull()
    expect(lesson.find('dictionary-sources')).toBeNull()
  })
})
