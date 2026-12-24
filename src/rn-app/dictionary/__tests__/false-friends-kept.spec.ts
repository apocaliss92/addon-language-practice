import { createElement } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderState } from '../../test-kit/hooks.js'
import { render } from '../../test-kit/render.js'
import { host } from '../../test-kit/viewer-kit.js'
import { friend, resetWorld } from '../../test-kit/world.js'
import { friendsKey } from '../../model/dictionary/word-state.js'
import { useFalseFriends, type FalseFriends } from '../use-dictionary.js'

vi.mock('react', async (original) => (await import('../../test-kit/hooks.js')).reactWithTestHooks(original))
vi.mock('../../practice.js', async () => ({ usePractice: (await import('../../test-kit/world.js')).practiceOfWorld }))

let seen: FalseFriends | null = null
function Probe(): null {
  seen = useFalseFriends()
  return null
}

// One app run for the whole file: the list in memory and the keeper are the module's, as on a phone.
describe('the false friends kept on the phone', () => {
  beforeEach(() => {
    seen = null
  })

  it('keeps the answer of the hub that came before the storage was ready, as soon as it is', async () => {
    const world = resetWorld('it-de')
    host.storage.ready = false
    world.dictionary.falseFriends.mockResolvedValue([friend()])
    const screen = render(createElement(Probe))
    await screen.settle()
    expect(seen?.state).toBe('ready')
    expect(host.storage.items.size).toBe(0)
    host.storage.ready = true
    renderState.markDirty()
    await screen.settle()
    expect(JSON.parse(host.storage.items.get(friendsKey('it-de')) ?? 'null')).toEqual({ pair: 'it-de', entries: [friend()] })
  })

  it('keeps one list per language pair, so the list of one pair never takes the place of another', async () => {
    const before = host.storage
    const world = resetWorld('it-en')
    host.storage = before
    world.dictionary.falseFriends.mockResolvedValue([friend({ id: 'library', word: 'library', looksLike: 'libreria', means: 'biblioteca', said: 'bookshop', wordId: null })])
    const screen = render(createElement(Probe))
    await screen.settle()
    expect(friendsKey('it-en')).not.toBe(friendsKey('it-de'))
    expect([...host.storage.items.keys()].sort()).toEqual([friendsKey('it-de'), friendsKey('it-en')].sort())
  })

  it('answers from the kept list of the pair when the hub does not', async () => {
    const before = host.storage
    const world = resetWorld('en-it')
    host.storage = before
    await host.storage.setItem(friendsKey('en-it'), JSON.stringify({ pair: 'en-it', entries: [friend({ id: 'camera', word: 'camera', wordId: 'wd.it.camera.k3x9ab2' })] }))
    world.dictionary.falseFriends.mockRejectedValue(new Error('no hub'))
    const screen = render(createElement(Probe))
    await screen.settle()
    expect(seen).toMatchObject({ state: 'kept', entries: [{ word: 'camera' }] })
  })
})
