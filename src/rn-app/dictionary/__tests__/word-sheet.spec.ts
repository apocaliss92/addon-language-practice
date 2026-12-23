import { createElement } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { addToReview } from '../../model/dictionary/word-state.js'
import { fireAction, render } from '../../test-kit/render.js'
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

const sheet = (): ReturnType<typeof render> => render(createElement(WordSheet, { id: word.id, onClose: () => undefined, onOpen: () => undefined }))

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
})
