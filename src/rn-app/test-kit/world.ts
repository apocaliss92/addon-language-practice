/**
 * What the drawn components of a spec stand on: the practice state (`usePractice`), the day (`useToday`)
 * and the idiom decks, each replaced by the spec's `vi.mock` with a read of `world`. A spec sets `world`
 * before it draws; `update` changes the progress as the real provider does and asks for another pass.
 */
import { vi, type Mock } from 'vitest'
import type { Idiom, Level } from '../../shared/content-schema.js'
import type { FalseFriendEntry, SearchReply, SourcesReply, WordPage, WordReply } from '../../shared/dictionary/schema.js'
import type { PackAction, PackJob, PackStatus } from '../../shared/dictionary/download.js'
import { DICTIONARY_SOURCES } from '../../shared/dictionary/sources.js'
import { emptyProgress, type Progress } from '../../shared/progress.js'
import type { PairStories } from '../use-story-shelf.js'
import type { DeckState } from '../model/review/idiom-list.js'
import type { SearchRequest } from '../model/dictionary/search.js'
import { renderState } from './hooks.js'
import { resetHost } from './viewer-kit.js'

export const NOW = new Date('2030-03-10T12:00:00Z')

export interface FakeDictionaryApi {
  readonly search: Mock<(request: SearchRequest, offset: number) => Promise<SearchReply>>
  readonly word: Mock<(pair: string, id: string) => Promise<WordReply>>
  readonly falseFriends: Mock<(pair: string) => Promise<readonly FalseFriendEntry[]>>
  readonly sources: Mock<() => Promise<SourcesReply>>
  readonly pack: Mock<(pair: string) => Promise<PackStatus>>
  readonly packAsk: Mock<(pair: string, action: PackAction) => Promise<PackStatus>>
}

export interface FakeDecks {
  state: DeckState
  idioms: readonly Idiom[]
  failed: readonly Level[]
  readonly retry: Mock<() => void>
}

export interface World {
  pair: string
  progress: Progress
  dictionary: FakeDictionaryApi
  /** The hub client, one object for the life of the world, as the real one keeps its identity across passes. */
  api: { readonly dictionary: FakeDictionaryApi }
  decks: FakeDecks
  /** Null: the catalog lists no story of the pair. */
  stories: PairStories | null
}

export const packStatus = (job: PackJob, installed = false, pair = 'it-de', update = false, canRemove = true): PackStatus => ({ pair, installed, update, job, canRemove })

export const emptyReply = (over: Partial<SearchReply> = {}): SearchReply => ({ hits: [], nextOffset: null, full: true, pack: 'ready', inflected: true, ...over })

function fresh(pair: string): World {
  const dictionary: FakeDictionaryApi = {
    search: vi.fn(async () => emptyReply()),
    word: vi.fn(async (): Promise<WordReply> => ({ found: false, full: true, pack: 'ready' })),
    falseFriends: vi.fn(async (): Promise<readonly FalseFriendEntry[]> => []),
    sources: vi.fn(async (): Promise<SourcesReply> => ({ sources: [...DICTIONARY_SOURCES], packs: [] })),
    // A hub whose packs are installed, unless the spec says otherwise.
    pack: vi.fn(async (asked: string): Promise<PackStatus> => packStatus({ kind: 'idle' }, true, asked)),
    packAsk: vi.fn(async (asked: string): Promise<PackStatus> => packStatus({ kind: 'idle' }, true, asked)),
  }
  return {
    pair,
    progress: emptyProgress(pair, NOW),
    dictionary,
    api: { dictionary },
    decks: { state: 'ready', idioms: [], failed: [], retry: vi.fn() },
    stories: null,
  }
}

export let world: World = fresh('it-de')

/** A new world for the pair, and a host as a phone that is online, in Italian, with its storage ready. */
export function resetWorld(pair = 'it-de'): World {
  resetHost()
  world = fresh(pair)
  return world
}

/** What `usePractice` answers in a spec. */
export const practiceOfWorld = (): unknown => ({
  api: world.api,
  pair: world.pair,
  pairs: [world.pair],
  modules: [],
  gapsByLevel: {},
  catalog: null,
  progress: world.progress,
  stories: world.stories,
  update: (change: (progress: Progress, now: Date) => Progress): void => {
    world.progress = change(world.progress, NOW)
    renderState.markDirty()
  },
})

/** What `useToday` answers in a spec: the dictionary reads the progress and the pair of it. */
export const todayOfWorld = (): unknown => ({ progress: world.progress, pair: world.pair })

export const decksOfWorld = (): unknown => world.decks

export const idiom = (id: string, term: string, meaning: string, level: Level, theme = 'Tema'): Idiom => ({ id, kind: 'idiom', term, meaning, level, literal: 'l', equivalence: 'none', register: 'neutral', usage: 'u', examples: [{ text: 'a', translation: 'b' }, { text: 'c', translation: 'd' }], theme })

export const friend = (over: Partial<FalseFriendEntry> = {}): FalseFriendEntry => ({ id: 'kalt', word: 'kalt', looksLike: 'caldo', means: 'freddo', said: 'warm', wordId: 'kalt', ...over })

export const page = (over: Partial<WordPage> = {}): WordPage => ({ id: 'wd.de.bouillon.k3x9ab2', source: 'wikdict', lang: 'de', head: 'Bouillon', pos: 'noun', genders: ['feminine'], forms: {}, senses: [{ gloss: null, translations: ['brodo'] }], item: null, level: null, examples: [], reviewKeys: ['wd.de.bouillon.k3x9ab2:recognise'], reviewWord: { term: 'Bouillon', meaning: 'brodo', pos: 'noun', gender: 'feminine' }, more: [], idioms: [], falseFriend: null, credit: 'wikdict', ...over })
