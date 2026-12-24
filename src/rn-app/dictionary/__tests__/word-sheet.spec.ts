import { createElement } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { addToReview } from '../../model/dictionary/word-state.js'
import { fire, fireAction, render } from '../../test-kit/render.js'
import { NOW, page, resetWorld, type World } from '../../test-kit/world.js'
import { WordPage } from '../WordPage.js'
import { WordSheet } from '../WordSheet.js'

vi.mock('react', async (original) => (await import('../../test-kit/hooks.js')).reactWithTestHooks(original))
vi.mock('../../practice.js', async () => ({ usePractice: (await import('../../test-kit/world.js')).practiceOfWorld }))
vi.mock('../../voice/ListenButton.js', () => ({ ListenButton: 'ListenButton', ListenLine: ({ children }: { readonly children: unknown }) => children }))

const word = page()

/** A world whose learner has the dictionary word in review, and a hub that has its page. */
function inReview(): World {
  const world = resetWorld()
  const added = addToReview(world.progress, word, NOW)
  if (!added.ok) throw new Error('the word could not be put in review')
  world.progress = added.progress
  world.dictionary.word.mockResolvedValue({ found: true, word, full: true, pack: 'ready' })
  return world
}

const sheet = (onSources: () => void = () => undefined): ReturnType<typeof render> => render(createElement(WordSheet, { id: word.id, onClose: () => undefined, onOpen: () => undefined, onSources }))

describe('the sheet of a word', () => {
  beforeEach(() => {
    resetWorld()
  })

  it('says a word is in review and cannot take it out: that is the full page', async () => {
    inReview()
    const screen = sheet()
    await screen.settle()
    expect(screen.find('word-in-review')).not.toBeNull()
    expect(screen.find('word-remove')).toBeNull()
    screen.unmount()

    const full = render(createElement(WordPage, { id: word.id, onBack: () => undefined }))
    await full.settle()
    expect(full.find('word-in-review')).not.toBeNull()
    expect(full.find('word-remove')).not.toBeNull()
  })

  it('asks the hub again from the word it could not show', async () => {
    const world = resetWorld()
    world.dictionary.word.mockRejectedValue(new Error('no hub'))
    const screen = sheet()
    await screen.settle()
    expect(world.dictionary.word).toHaveBeenCalledTimes(1)
    const missing = screen.ofType('EmptyState')
    expect(missing).toHaveLength(1)
    world.dictionary.word.mockResolvedValue({ found: true, word, full: true, pack: 'ready' })
    fireAction(missing[0]!)
    await screen.settle()
    expect(world.dictionary.word).toHaveBeenCalledTimes(2)
    expect(screen.find('sheet-meanings')).not.toBeNull()
  })

  it('credits the source of a word the dictionary gave and leads to the sources; a word that is ours has neither', async () => {
    const world = resetWorld()
    world.dictionary.word.mockResolvedValue({ found: true, word, full: true, pack: 'ready' })
    const onSources = vi.fn()
    const screen = sheet(onSources)
    await screen.settle()
    expect(screen.get('dictionary-credit').children.join('')).toContain('WikDict')
    fire(screen.get('dictionary-sources'), 'onPress')
    expect(onSources).toHaveBeenCalledTimes(1)
    screen.unmount()

    resetWorld().dictionary.word.mockResolvedValue({ found: true, word: page({ source: 'own', credit: null }), full: true, pack: 'ready' })
    const ours = sheet()
    await ours.settle()
    expect(ours.find('sheet-meanings')).not.toBeNull()
    expect(ours.find('dictionary-credit')).toBeNull()
    expect(ours.find('dictionary-sources')).toBeNull()
  })
})
