import { createElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SEARCH_DELAY_MS } from '../../model/dictionary/search.js'
import { renderState } from '../../test-kit/hooks.js'
import { fire, render, type HostNode } from '../../test-kit/render.js'
import { POLL_MS } from '../../model/dictionary/pack-card.js'
import { host } from '../../test-kit/viewer-kit.js'
import { emptyReply, friend, idiom, packStatus, page, resetWorld, type World } from '../../test-kit/world.js'
import { DictionarySection } from '../DictionarySection.js'

vi.mock('react', async (original) => (await import('../../test-kit/hooks.js')).reactWithTestHooks(original))
vi.mock('../../practice.js', async () => ({ usePractice: (await import('../../test-kit/world.js')).practiceOfWorld }))
vi.mock('../../today/use-today.js', async () => ({ useToday: (await import('../../test-kit/world.js')).todayOfWorld }))
vi.mock('../../review/use-idiom-decks.js', async () => ({ useIdiomDecks: (await import('../../test-kit/world.js')).decksOfWorld }))
vi.mock('../../CourseGate.js', () => ({ CourseGate: ({ children }: { readonly children: () => unknown }) => children() }))
vi.mock('../../review/IdiomDetail.js', () => ({ IdiomDetail: 'IdiomDetail' }))
vi.mock('../../voice/ListenButton.js', () => ({ ListenButton: 'ListenButton', ListenLine: ({ children }: { readonly children: unknown }) => children }))

type Drawn = ReturnType<typeof render>

// The false friends are asked once per pair and app run: every test of this file gives the same list.
const GONE = 'wd.de.kalt.gone000'
const FRIENDS = [friend({ wordId: GONE }), friend({ id: 'bouillon', word: 'Bouillon', looksLike: 'bollo', means: 'brodo', said: 'Stempel', wordId: page().id })]

function open(set: (world: World) => void = () => undefined): { readonly world: World; readonly screen: Drawn } {
  const world = resetWorld()
  world.dictionary.falseFriends.mockResolvedValue(FRIENDS)
  set(world)
  return { world, screen: render(createElement(DictionarySection)) }
}

const chips = (screen: Drawn, at: number): HostNode => {
  const found = screen.ofType('FilterChips')[at]
  if (found === undefined) throw new Error(`there is no chip row ${at} on screen`)
  return found
}
const choose = (screen: Drawn, filter: string): void => {
  fire(chips(screen, 0), 'onChange', [filter])
  screen.flush()
}
/** Types in the field and lets the pause before the hub is asked go by. */
async function type(screen: Drawn, text: string): Promise<void> {
  fire(screen.get('dict-search'), 'onChange', text)
  screen.flush()
  vi.advanceTimersByTime(SEARCH_DELAY_MS)
  await screen.settle()
}
const ids = (screen: Drawn, prefix: string): readonly string[] => screen.nodes().map((node) => node.props['testID']).filter((id): id is string => typeof id === 'string' && id.startsWith(prefix))

describe('the Dictionary screen', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('narrows the idioms to the level of the chip pressed', async () => {
    const { screen } = open((world) => {
      world.decks.idioms = [idiom('i-a1', 'Schwein haben', 'avere fortuna', 'A1'), idiom('i-b1', 'Tomaten auf den Augen haben', 'non vedere', 'B1')]
    })
    await screen.settle()
    choose(screen, 'idioms')
    expect(ids(screen, 'dict-idiom-')).toEqual(['dict-idiom-i-a1', 'dict-idiom-i-b1'])
    expect(chips(screen, 1).props['options']).toEqual([{ id: 'all', label: 'Tutti' }, { id: 'A1', label: 'A1' }, { id: 'B1', label: 'B1' }])
    fire(chips(screen, 1), 'onChange', ['B1'])
    screen.flush()
    expect(ids(screen, 'dict-idiom-')).toEqual(['dict-idiom-i-b1'])
    expect(chips(screen, 1).props['selected']).toEqual(['B1'])
    fire(chips(screen, 1), 'onChange', ['all'])
    screen.flush()
    expect(ids(screen, 'dict-idiom-')).toEqual(['dict-idiom-i-a1', 'dict-idiom-i-b1'])
  })

  it('keeps the way to the sources when nothing is typed and when the hub has no dictionary', async () => {
    const { world, screen } = open((w) => {
      w.dictionary.search.mockResolvedValue(emptyReply({ full: false, pack: 'absent' }))
    })
    await screen.settle()
    expect(screen.find('dictionary-sources')).not.toBeNull()
    expect(screen.find('dictionary-credit')).toBeNull()
    await type(screen, 'hund')
    expect(world.dictionary.search).toHaveBeenCalledTimes(1)
    expect(screen.ofType('EmptyState')).toHaveLength(1)
    expect(screen.find('dict-words')).toBeNull()
    expect(screen.find('dictionary-credit')).toBeNull()
    fire(screen.get('dictionary-sources'), 'onPress')
    await screen.settle()
    expect(screen.find('dict-search')).toBeNull()
    expect(screen.find('source-wikdict')).not.toBeNull()
  })

  it('says in "Tutto" that the idioms could not be read, and offers to read them again', async () => {
    const { world, screen } = open((w) => {
      w.decks.state = 'failed'
    })
    await screen.settle()
    await type(screen, 'hund')
    expect(screen.find('dict-idioms-failed')).not.toBeNull()
    fire(screen.get('dict-idioms-retry'), 'onPress')
    expect(world.decks.retry).toHaveBeenCalledTimes(1)
  })

  it('opens the page of a false friend the hub has', async () => {
    const { world, screen } = open((w) => {
      w.dictionary.word.mockResolvedValue({ found: true, word: page(), full: true, pack: 'ready' })
    })
    await screen.settle()
    choose(screen, 'friends')
    fire(screen.get('dict-friend-bouillon'), 'onPress')
    await screen.settle()
    expect(world.dictionary.word).toHaveBeenCalledWith('it-de', page().id)
    expect(screen.find('word-head')).not.toBeNull()
    expect(screen.find('dict-search')).toBeNull()
  })

  it('looks the word of a false friend up when the page it kept is gone from the hub', async () => {
    const { world, screen } = open()
    await screen.settle()
    choose(screen, 'friends')
    fire(screen.get('dict-friend-kalt'), 'onPress')
    await screen.settle()
    expect(world.dictionary.word).toHaveBeenCalledWith('it-de', GONE)
    expect(screen.get('dict-search').props['value']).toBe('kalt')
    expect(chips(screen, 0).props['selected']).toEqual(['all'])
    vi.advanceTimersByTime(SEARCH_DELAY_MS)
    await screen.settle()
    expect(world.dictionary.search).toHaveBeenCalledWith({ pair: 'it-de', lang: 'de', q: 'kalt' }, 0)
  })

  it('says a page is missing, and does not search, when the hub did not answer for it', async () => {
    const { world, screen } = open((w) => {
      w.dictionary.word.mockRejectedValue(new Error('no hub'))
    })
    await screen.settle()
    choose(screen, 'friends')
    fire(screen.get('dict-friend-kalt'), 'onPress')
    await screen.settle()
    expect(screen.find('dict-search')).toBeNull()
    expect(screen.ofType('EmptyState').map((node) => node.props['title'])).toEqual(['Non trovo questa parola'])
    expect(world.dictionary.search).not.toHaveBeenCalled()
  })

  describe('the download of the full dictionary', () => {
    /** Lets the screen read the state of the hub again, as it does while the hub is at work. */
    async function poll(screen: Drawn): Promise<void> {
      vi.advanceTimersByTime(POLL_MS)
      await screen.settle()
    }

    it('is not offered on a hub that has the packs, nor while the hub has not said', async () => {
      const { world, screen } = open()
      expect(screen.find('dict-pack')).toBeNull()
      await screen.settle()
      expect(world.dictionary.pack).toHaveBeenCalledWith('it-de')
      expect(screen.find('dict-pack')).toBeNull()
      const unreached = open((w) => {
        w.dictionary.pack.mockRejectedValue(new Error('no hub'))
      })
      await unreached.screen.settle()
      expect(unreached.screen.find('dict-pack')).toBeNull()
    })

    it('asks before anything is downloaded: the size first, then the download, with its progress and a way to stop', async () => {
      const { world, screen } = open((w) => {
        w.dictionary.pack.mockResolvedValue(packStatus({ kind: 'idle' }))
        w.dictionary.search.mockResolvedValue(emptyReply({ full: false, pack: 'absent' }))
      })
      await screen.settle()
      expect(screen.find('dict-pack')).not.toBeNull()
      expect(world.dictionary.packAsk).not.toHaveBeenCalled()
      // It belongs to the search of the dictionary, not to the lists of our own idioms and false friends.
      choose(screen, 'idioms')
      expect(screen.find('dict-pack')).toBeNull()
      choose(screen, 'all')
      await type(screen, 'hund')
      expect(world.dictionary.search).toHaveBeenCalledTimes(1)

      world.dictionary.packAsk.mockResolvedValue(packStatus({ kind: 'looking' }))
      fire(screen.get('dict-pack-ask'), 'onPress')
      await screen.settle()
      expect(world.dictionary.packAsk).toHaveBeenLastCalledWith('it-de', 'offer')
      expect(screen.find('dict-pack-ask')).toBeNull()
      expect(screen.find('dict-pack-looking')).not.toBeNull()

      world.dictionary.pack.mockResolvedValue(packStatus({ kind: 'offered', bytes: 42_041_344 }))
      await poll(screen)
      expect(screen.get('dict-pack-download').props['label']).toBe('Scarica 42,0 MB')
      expect(world.dictionary.packAsk).toHaveBeenCalledTimes(1)

      world.dictionary.packAsk.mockResolvedValue(packStatus({ kind: 'running', received: 0, bytes: 42_041_344 }))
      fire(screen.get('dict-pack-download'), 'onPress')
      await screen.settle()
      expect(world.dictionary.packAsk).toHaveBeenLastCalledWith('it-de', 'download')
      world.dictionary.pack.mockResolvedValue(packStatus({ kind: 'running', received: 21_020_672, bytes: 42_041_344 }))
      await poll(screen)
      expect(screen.text()).toContain('21,0 MB di 42,0 MB (50%)')
      expect(screen.find('dict-pack-download')).toBeNull()

      // The hub stops, and says so the next time it is read.
      world.dictionary.pack.mockResolvedValue(packStatus({ kind: 'offered', bytes: 42_041_344 }))
      fire(screen.get('dict-pack-cancel'), 'onPress')
      await screen.settle()
      expect(world.dictionary.packAsk).toHaveBeenLastCalledWith('it-de', 'cancel')
      await poll(screen)
      expect(screen.find('dict-pack-download')).not.toBeNull()
    })

    it('shows a download that was already running on the hub, and searches again when the packs are in', async () => {
      const { world, screen } = open((w) => {
        w.dictionary.pack.mockResolvedValue(packStatus({ kind: 'running', received: 1_000_000, bytes: 10_000_000 }))
        w.dictionary.search.mockResolvedValue(emptyReply({ full: false, pack: 'absent' }))
      })
      await screen.settle()
      expect(screen.find('dict-pack-cancel')).not.toBeNull()
      await type(screen, 'hund')
      expect(world.dictionary.search).toHaveBeenCalledTimes(1)
      world.dictionary.pack.mockResolvedValue(packStatus({ kind: 'idle' }, true))
      world.dictionary.search.mockResolvedValue(emptyReply())
      await poll(screen)
      expect(screen.find('dict-pack')).toBeNull()
      vi.advanceTimersByTime(SEARCH_DELAY_MS)
      await screen.settle()
      expect(world.dictionary.search).toHaveBeenCalledTimes(2)
      // Nothing is asked of the hub once it has nothing under way.
      const asked = world.dictionary.pack.mock.calls.length
      await poll(screen)
      expect(world.dictionary.pack.mock.calls.length).toBe(asked)
    })

    it.each([
      ['offer', 'network', 'offer'],
      ['download', 'checksum', 'download'],
      ['download', 'no-space', 'download'],
    ] as const)('says why the %s failed (%s) and asks that step again', async (step, reason, action) => {
      const { world, screen } = open((w) => {
        w.dictionary.pack.mockResolvedValue(packStatus({ kind: 'failed', step, reason }))
      })
      await screen.settle()
      expect(screen.find(`dict-pack-failed-${reason}`)).not.toBeNull()
      world.dictionary.packAsk.mockResolvedValue(packStatus({ kind: 'looking' }))
      fire(screen.get('dict-pack-retry'), 'onPress')
      await screen.settle()
      expect(world.dictionary.packAsk).toHaveBeenLastCalledWith('it-de', action)
    })

    it('says when the request did not reach the hub, and is not offered offline', async () => {
      const { world, screen } = open((w) => {
        w.dictionary.pack.mockResolvedValue(packStatus({ kind: 'idle' }))
        w.dictionary.packAsk.mockRejectedValue(new Error('no hub'))
      })
      await screen.settle()
      fire(screen.get('dict-pack-ask'), 'onPress')
      await screen.settle()
      expect(screen.find('dict-pack-unreached')).not.toBeNull()
      expect(screen.find('dict-pack-ask')).not.toBeNull()
      // The connection goes: the hub cannot be asked, so nothing is offered.
      host.network = { kind: 'offline' }
      renderState.markDirty()
      screen.flush()
      expect(screen.find('dict-pack')).toBeNull()
      const offline = open((w) => {
        host.network = { kind: 'offline' }
        w.dictionary.pack.mockResolvedValue(packStatus({ kind: 'idle' }))
      })
      await offline.screen.settle()
      expect(offline.screen.find('dict-pack')).toBeNull()
      expect(world.dictionary.packAsk).toHaveBeenCalledTimes(1)
    })
  })
})
