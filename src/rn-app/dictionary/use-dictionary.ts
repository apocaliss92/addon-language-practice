import { useEffect, useMemo, useRef, useState } from 'react'
import { logger, useKitStorage } from '@dominevo/viewer-kit'
import { splitPair } from '../../shared/content/common.js'
import type { Language } from '../../shared/content-schema.js'
import type { PackAction, PackStatus } from '../../shared/dictionary/download.js'
import type { FalseFriendEntry, PackState, SourcesReply, WordPage } from '../../shared/dictionary/schema.js'
import { ApiError } from '../api.js'
import { useKitNetwork } from '../kit.js'
import { createSearchRunner, lessonWordOf, phoneWords, SEARCH_DELAY_MS, type PhoneWord, type SearchRequest, type SearchState } from '../model/dictionary/search.js'
import { packPolls, POLL_MS } from '../model/dictionary/pack-card.js'
import { createFriendsKeeper } from '../model/dictionary/view.js'
import { friendsKey, friendsText, phonePage, storedFriendsOf } from '../model/dictionary/word-state.js'
import { wordCatalog } from '../model/review/words.js'
import { usePractice } from '../practice.js'

const NAMESPACE = 'language-practice'
const said = (error: unknown): string => (error instanceof Error ? error.message : String(error))

export interface DictionaryPair {
  readonly pair: string
  readonly known: Language
  readonly learned: Language
}

/** The active pair as the dictionary reads it: the language the learner knows and the one they learn. */
export function useDictionaryPair(): DictionaryPair | null {
  const { pair } = usePractice()
  return useMemo(() => {
    const parts = pair === null ? null : splitPair(pair)
    return pair === null || parts === null ? null : { pair, known: parts.from, learned: parts.to }
  }, [pair])
}

/** False only when the phone says it has no connection; "not known yet" counts as online, and a request that fails says the rest. */
export function useOnline(): boolean {
  return useKitNetwork()?.kind !== 'offline'
}

/** The words the phone can answer about alone: the downloaded lessons' and the dictionary words in review. */
export function usePhoneWords(learned: Language): readonly PhoneWord[] {
  const { modules, pair, progress } = usePractice()
  const lessons = useMemo(() => wordCatalog(modules.filter((m) => `${m.from}-${m.to}` === pair)).map((word) => lessonWordOf(word.item)), [modules, pair])
  const kept = progress?.words
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => phoneWords(lessons, progress, learned), [lessons, kept, learned])
}

export interface DictionarySearch {
  readonly state: SearchState
  readonly more: () => void
  readonly retry: () => void
}

/** The search of the hub's dictionary for what is typed: asked after a pause, never while offline (`createSearchRunner`). Asked again when `version` changes: the hub's dictionary is another one (its packs were just installed). */
export function useDictionarySearch(request: SearchRequest | null, online: boolean, version = 0): DictionarySearch {
  const { api } = usePractice()
  const [state, setState] = useState<SearchState>({ kind: 'idle' })
  const runner = useMemo(() => createSearchRunner({ search: api.dictionary.search, refused: (error) => error instanceof ApiError && error.status === 400, delayMs: SEARCH_DELAY_MS, setTimer: (run, ms) => setTimeout(run, ms), clearTimer: (timer: ReturnType<typeof setTimeout>) => clearTimeout(timer), publish: setState }), [api])
  useEffect(() => () => runner.stop(), [runner])
  const pair = request?.pair
  const lang = request?.lang
  const q = request?.q
  useEffect(() => {
    runner.ask(online && pair !== undefined && lang !== undefined && q !== undefined ? { pair, lang, q } : null)
  }, [runner, online, pair, lang, q, version])
  return { state, more: runner.more, retry: runner.retry }
}

export type WordLoad =
  | { readonly kind: 'loading' }
  /** `from` says who answered: the hub, or the phone alone because it is offline, the hub failed, or the hub's dictionary has no page for it (`pack`). */
  | { readonly kind: 'ready'; readonly page: WordPage; readonly from: 'hub' | 'offline' | 'failed' | 'pack' }
  | { readonly kind: 'missing'; readonly why: 'offline' | 'failed' | PackState }

/** The page of a word: the hub's when it answers, else what the phone holds of it. An answer for a word that is no longer the one asked is dropped. */
export function useWordPage(id: string, words: readonly PhoneWord[], online: boolean): { readonly load: WordLoad; readonly retry: () => void } {
  const { api, pair } = usePractice()
  const [load, setLoad] = useState<WordLoad>({ kind: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const phone = useRef(words)
  phone.current = words
  useEffect(() => {
    let current = true
    const fromPhone = (why: 'offline' | 'failed'): WordLoad => {
      const page = phonePage(phone.current, id)
      return page === null ? { kind: 'missing', why } : { kind: 'ready', page, from: why }
    }
    if (pair === null || !online) {
      setLoad(fromPhone('offline'))
      return
    }
    setLoad({ kind: 'loading' })
    api.dictionary.word(pair, id).then(
      (reply) => {
        if (!current) return
        if (reply.found) return setLoad({ kind: 'ready', page: reply.word, from: 'hub' })
        // The hub has no page: a word of the phone (one in review whose dictionary is gone) is still shown from the phone.
        const page = phonePage(phone.current, id)
        setLoad(page === null ? { kind: 'missing', why: reply.pack } : { kind: 'ready', page, from: 'pack' })
      },
      (error: unknown) => {
        logger.warn(NAMESPACE, `the dictionary page of ${id} could not be read from the hub`, { error: said(error) })
        if (current) setLoad(fromPhone('failed'))
      },
    )
    return () => {
      current = false
    }
  }, [api, pair, id, online, attempt])
  return { load, retry: () => setAttempt((n) => n + 1) }
}

const friendsInMemory = new Map<string, readonly FalseFriendEntry[]>()
/** The phone's storage once it is ready, and the keeper that writes the hub's list to it: one for the app run, like the list in memory, so an answer is saved whichever screen is open when the storage becomes ready. */
let phoneStore: ReturnType<typeof useKitStorage> | null = null
const keeper = createFriendsKeeper<FalseFriendEntry>((pair, entries) => {
  phoneStore?.setItem(friendsKey(pair), friendsText(pair, entries)).catch((error: unknown) => logger.warn(NAMESPACE, 'the false friends could not be kept on the phone', { error: said(error) }))
})

export interface FalseFriends {
  /** `ready` from the hub, `kept` from the phone's copy (the hub was not reached), `failed` with neither. */
  readonly state: 'loading' | 'ready' | 'kept' | 'failed'
  readonly entries: readonly FalseFriendEntry[]
  readonly retry: () => void
}

/**
 * The false friends of the active pair. Asked of the hub once per pair and app run, and kept on the phone
 * (one value per pair) so the warning of a review card needs no hub; the kept copy answers while the hub does not.
 * The hub's answer is kept whenever the storage is ready, also when it became ready after the answer.
 */
export function useFalseFriends(): FalseFriends {
  const { api, pair } = usePractice()
  const storage = useKitStorage(NAMESPACE)
  const store = useRef(storage)
  store.current = storage
  const [attempt, setAttempt] = useState(0)
  const [seen, setSeen] = useState<{ readonly pair: string | null; readonly state: FalseFriends['state']; readonly entries: readonly FalseFriendEntry[] }>({ pair: null, state: 'loading', entries: [] })
  const ready = storage.ready
  useEffect(() => {
    if (!ready) return
    phoneStore = store.current
    keeper.storage(true)
  }, [ready])
  useEffect(() => {
    if (pair === null) return
    const known = friendsInMemory.get(pair)
    if (known !== undefined) return setSeen({ pair, state: 'ready', entries: known })
    let current = true
    setSeen({ pair, state: 'loading', entries: [] })
    api.dictionary.falseFriends(pair).then(
      (entries) => {
        friendsInMemory.set(pair, entries)
        if (current) setSeen({ pair, state: 'ready', entries })
        // Offered also when this screen is gone, and before the storage is ready: the keeper saves it as soon as it is.
        keeper.offer(pair, entries)
      },
      async (error: unknown) => {
        logger.warn(NAMESPACE, `the false friends of ${pair} could not be read from the hub`, { error: said(error) })
        const kept = store.current.ready ? storedFriendsOf(await store.current.getItem(friendsKey(pair)).catch(() => null), pair) : null
        if (current) setSeen(kept === null ? { pair, state: 'failed', entries: [] } : { pair, state: 'kept', entries: kept })
      },
    )
    return () => {
      current = false
    }
  }, [api, pair, attempt, ready])
  const mine = seen.pair === pair
  return { state: mine ? seen.state : 'loading', entries: mine ? seen.entries : [], retry: () => setAttempt((n) => n + 1) }
}

/** The false friends a review card looks its word up in (`friendOnCard`); empty while the list is not known. */
export function useCardFriends(): readonly FalseFriendEntry[] {
  return useFalseFriends().entries
}

export type SourcesLoad = { readonly kind: 'loading' } | { readonly kind: 'ready'; readonly reply: SourcesReply } | { readonly kind: 'failed' }

export function useSources(): { readonly load: SourcesLoad; readonly retry: () => void } {
  const { api } = usePractice()
  const [load, setLoad] = useState<SourcesLoad>({ kind: 'loading' })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let current = true
    setLoad({ kind: 'loading' })
    api.dictionary.sources().then(
      (reply) => {
        if (current) setLoad({ kind: 'ready', reply })
      },
      (error: unknown) => {
        logger.warn(NAMESPACE, 'the dictionary sources could not be read from the hub', { error: said(error) })
        if (current) setLoad({ kind: 'failed' })
      },
    )
    return () => {
      current = false
    }
  }, [api, attempt])
  return { load, retry: () => setAttempt((n) => n + 1) }
}

export interface PackDownload {
  /** What the hub says of the packs of the pair and of their download; null while it has not said (or cannot be asked). */
  readonly status: PackStatus | null
  /** A step the person asked for. */
  readonly ask: (action: PackAction) => void
  /** A step was sent and the hub has not answered yet. */
  readonly asking: boolean
  /** The last step did not reach the hub. */
  readonly unreached: boolean
  /** Counts the times the packs became installed while the screen was open: what a search asks again on. */
  readonly installs: number
}

/**
 * The download of the full dictionary of a pair. Everything is the hub's: this reads its state when the
 * screen opens, again every `POLL_MS` only while the hub is looking or downloading, and sends it the steps
 * the person asks for. Nothing is asked offline, and nothing here starts a download by itself.
 */
export function usePackDownload(pair: string, online: boolean): PackDownload {
  const { api } = usePractice()
  const [seen, setSeen] = useState<{ readonly pair: string; readonly status: PackStatus } | null>(null)
  const [asking, setAsking] = useState(false)
  const [unreached, setUnreached] = useState(false)
  const [installs, setInstalls] = useState(0)
  const status = seen !== null && seen.pair === pair && online ? seen.status : null
  const installed = useRef<boolean | null>(null)
  const take = (next: PackStatus): void => {
    if (installed.current === false && next.installed) setInstalls((n) => n + 1)
    installed.current = next.installed
    setSeen({ pair, status: next })
  }
  const taker = useRef(take)
  taker.current = take
  const polls = packPolls(status)
  useEffect(() => {
    if (!online) return
    let current = true
    const read = (): void => {
      api.dictionary.pack(pair).then(
        (next) => {
          if (current) taker.current(next)
        },
        (error: unknown) => logger.warn(NAMESPACE, `the state of the dictionary download of ${pair} could not be read from the hub`, { error: said(error) }),
      )
    }
    if (!polls) {
      read()
      return () => {
        current = false
      }
    }
    const timer = setInterval(read, POLL_MS)
    return () => {
      current = false
      clearInterval(timer)
    }
  }, [api, pair, online, polls])
  const ask = (action: PackAction): void => {
    setAsking(true)
    setUnreached(false)
    api.dictionary.packAsk(pair, action).then(
      (next) => {
        setAsking(false)
        taker.current(next)
      },
      (error: unknown) => {
        logger.warn(NAMESPACE, `the dictionary download of ${pair} could not be asked of the hub (${action})`, { error: said(error) })
        setAsking(false)
        setUnreached(true)
      },
    )
  }
  return { status, ask, asking, unreached, installs }
}
