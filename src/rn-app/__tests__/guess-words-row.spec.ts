/** The "Words to guess" row of the reminder settings (planning#1504). */
import { createElement } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { guessWordsOf } from '../../shared/progress.js'
import { GuessWordsRow } from '../GuessWordsRow.js'
import { fire, render } from '../test-kit/render.js'
import { resetWorld, world } from '../test-kit/world.js'

vi.mock('react', async (original) => (await import('../test-kit/hooks.js')).reactWithTestHooks(original))
vi.mock('../practice.js', async () => ({ usePractice: (await import('../test-kit/world.js')).practiceOfWorld }))

describe('the words to guess', () => {
  beforeEach(() => {
    resetWorld()
  })

  it('offers none to ten, with the three a learner starts from chosen', () => {
    const [row] = render(createElement(GuessWordsRow)).ofType('SelectRow')
    expect(row?.props['label']).toBe('Parole da indovinare')
    expect(row?.props['value']).toBe(3)
    expect(row?.props['options']).toEqual([{ value: 0, label: 'Nessuna' }, ...Array.from({ length: 10 }, (_, i) => ({ value: i + 1, label: String(i + 1) }))])
  })

  it('saves what the learner picks, none included', () => {
    const screen = render(createElement(GuessWordsRow))
    fire(screen.ofType('SelectRow')[0] ?? screen.get('missing'), 'onChange', 7)
    screen.flush()
    expect(guessWordsOf(world.progress)).toBe(7)
    expect(screen.ofType('SelectRow')[0]?.props['value']).toBe(7)
    fire(screen.ofType('SelectRow')[0] ?? screen.get('missing'), 'onChange', 0)
    expect(guessWordsOf(world.progress)).toBe(0)
  })
})
