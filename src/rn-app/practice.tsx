import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { logger, useKitStorage } from '@dominevo/viewer-kit'
import type { Catalog, CatalogLevel, IdiomDeck, LevelContent, LevelIndex, PlacementTest, UnitFile } from '../shared/content-schema.js'
import { setReminder, type Progress } from '../shared/progress.js'
import type { ProgressOp } from '../shared/progress-ops.js'
import { AppNeedsUpdate, adoptRemote, applyLocalChange, runSync, type SyncPort, type SyncState } from '../shared/sync.js'
import { deviceTimeZone } from '../shared/time-zone.js'
import { useLanguageApi, type LanguageApi } from './api.js'
import { HashCache, contentStateOf, loadIdioms, loadLevel, type ContentProgress, type ContentState } from './model/level-loader.js'
import { cleanLeftovers, leavePair, loadPair, migrateLegacy, persistPair, rawKeyOf } from './model/phone-store.js'
import { activePair } from './model/stored.js'

const NAMESPACE = 'language-practice'
const KEY_PAIR = 'pair'

export type ProgressUpdate = (progress: Progress, now: Date) => Progress

export interface Practice {
  /** `false` until the device storage has been read: not-yet-known is never "nothing there". */
  readonly ready: boolean
  readonly api: LanguageApi
  readonly catalog: Catalog | null
  /** The content of the active pair, read online: still asking, the hub cannot be reached, the hub has nothing for it, or ready. */
  readonly content: ContentState
  /** The levels of the active pair (`content === 'ready'`). */
  readonly modules: readonly LevelContent[]
  readonly pair: string | null
  readonly pairs: readonly string[]
  readonly progress: Progress | null
  /** The progress is saved on this phone but the hub has not confirmed it yet. */
  readonly syncPending: boolean
  /** The phone could not write the progress (no space): the answer is kept in memory and sent to the hub, but a restart would lose what the hub has not taken. */
  readonly saveFailed: boolean
  /** The hub or the phone holds a document written by a newer app: this one writes nothing over it and must be updated. */
  readonly needsUpdate: boolean
  readonly choosePair: (pair: string) => void
  /** Asks the hub for the catalog and the active pair's levels again. */
  readonly retryContent: () => void
  readonly update: (change: ProgressUpdate) => void
  /** The placement test of the active pair, read from the hub. */
  readonly loadPlacement: () => Promise<PlacementTest | null>
  /** The idiom deck of a level, read from the hub (null when the level has none). */
  readonly loadIdioms: (entry: CatalogLevel) => Promise<IdiomDeck | null>
}

const PracticeContext = createContext<Practice | null>(null)

export function usePractice(): Practice {
  const value = useContext(PracticeContext)
  if (value === null) throw new Error('usePractice outside the PracticeProvider')
  return value
}

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error))

/**
 * The app's state: the progress of the active language pair (on the phone, in shards) and its sync with the
 * hub, and the course content read online. The phone is the first copy of progress: it is written before
 * anything is sent, every change is queued as small operations (`outbox`, also on the phone) and a send that
 * fails leaves `syncPending` set; the next sync merges the hub's copy in (`runSync`). One provider above
 * `AppSections`, so every section sees the same state.
 */
export function PracticeProvider({ children }: { readonly children: ReactNode }): React.JSX.Element {
  const api = useLanguageApi()
  const storage = useKitStorage(NAMESPACE)
  const store = useRef(storage)
  store.current = storage

  const [ready, setReady] = useState(false)
  const [catalog, setCatalog] = useState<Catalog | null>(null)
  const [catalogAsk, setCatalogAsk] = useState<ContentProgress['catalog']>('pending')
  const [levelsAsk, setLevelsAsk] = useState<ContentProgress['levels']>('pending')
  const [modules, setModules] = useState<readonly LevelContent[]>([])
  const [retry, setRetry] = useState(0)
  const [chosen, setChosen] = useState<string | null>(null)
  const [progress, setProgress] = useState<Progress | null>(null)
  const [syncPending, setSyncPending] = useState(false)
  const [saveFailed, setSaveFailed] = useState(false)
  const [needsUpdate, setNeedsUpdate] = useState(false)

  const pairs = useMemo(() => [...new Set((catalog?.levels ?? []).map((l) => l.pair))], [catalog])
  // Progress lives on the phone: without the catalog the chosen pair still works.
  const pair = pairs.length > 0 ? activePair(chosen, pairs) : chosen

  const writeKey = useCallback((key: string, value: string): void => {
    store.current.setItem(key, value).catch((error: unknown) => logger.warn('language-practice', `could not save ${key}`, { error: messageOf(error) }))
  }, [])

  // 1. read the device
  useEffect(() => {
    if (!storage.ready) return
    let alive = true
    void (async () => {
      const pairName = await storage.getItem(KEY_PAIR)
      await cleanLeftovers(storage)
      if (!alive) return
      setChosen(pairName)
      setReady(true)
    })().catch((error: unknown) => {
      logger.warn('language-practice', 'could not read the device storage', { error: messageOf(error) })
      if (alive) setReady(true)
    })
    return () => {
      alive = false
    }
  }, [storage.ready, storage])

  // 2. the content, online: the catalog, then the levels of the active pair; files are cached in memory by hash
  const indexes = useRef(new HashCache<LevelIndex>())
  const unitFiles = useRef(new HashCache<UnitFile>())
  const decks = useRef(new HashCache<IdiomDeck>())

  useEffect(() => {
    if (!ready) return
    let alive = true
    setCatalogAsk('pending')
    api.catalog().then(
      (fresh) => {
        if (!alive) return
        setCatalog(fresh)
        setCatalogAsk('answered')
      },
      (error: unknown) => {
        logger.warn('language-practice', 'could not read the catalog', { error: messageOf(error) })
        if (alive) setCatalogAsk('failed')
      },
    )
    return () => {
      alive = false
    }
  }, [ready, api, retry])

  useEffect(() => {
    if (catalog === null || pair === null) {
      setModules([])
      setLevelsAsk(catalogAsk === 'answered' ? 'none' : 'pending')
      return
    }
    const mine = catalog.levels.filter((l) => l.pair === pair)
    if (mine.length === 0) {
      setModules([])
      setLevelsAsk('none')
      return
    }
    let alive = true
    setLevelsAsk('pending')
    Promise.all(mine.map((entry) => loadLevel(entry, api.files, indexes.current, unitFiles.current))).then(
      (levels) => {
        if (!alive) return
        setModules(levels)
        setLevelsAsk('loaded')
      },
      (error: unknown) => {
        logger.warn('language-practice', 'could not read the levels', { error: messageOf(error) })
        if (alive) setLevelsAsk('failed')
      },
    )
    return () => {
      alive = false
    }
  }, [catalog, catalogAsk, pair, api, retry])

  const content = contentStateOf({ catalog: catalogAsk, levels: levelsAsk })
  const retryContent = useCallback((): void => setRetry((n) => n + 1), [])

  // 3. the progress of the active pair: phone first, then synced with the hub as small operations
  const stateRef = useRef<SyncState | null>(null)
  /** What the phone holds for the active pair, as far as it is known; null before the first read and after a failed move. */
  const saved = useRef<SyncState | null>(null)
  /** Saves run one after another: a save writes the difference from the last one that succeeded. */
  const writes = useRef<Promise<unknown>>(Promise.resolve())
  const syncing = useRef(false)
  const syncAgain = useRef(false)
  /** Operations of changes made while a sync was in flight; the sync's result does not contain them. */
  const during = useRef<readonly ProgressOp[]>([])
  const deviceId = useRef(Math.random().toString(36).slice(2, 8))
  const counter = useRef(0)
  const newId = useCallback((): string => {
    counter.current += 1
    return `${deviceId.current}${Date.now().toString(36)}${counter.current.toString(36)}`
  }, [])

  const save = useCallback((next: SyncState): void => {
    writes.current = writes.current.then(async () => {
      const failed = await persistPair(store.current, saved.current, next)
      if (failed.length === 0) saved.current = next
      // On a failure `saved` stays where it was, so the next save writes this change's shards again.
      setSaveFailed(failed.length > 0)
      if (failed.length > 0) logger.warn('language-practice', 'the phone could not save the progress; it is kept in memory and sent to the hub', { keys: failed.join(',') })
    })
  }, [])

  const commit = useCallback(
    (next: SyncState): void => {
      stateRef.current = next
      setProgress(next.progress)
      save(next)
    },
    [save],
  )

  const port = useMemo<SyncPort>(() => ({ fetch: (p, rev) => api.progress(p, rev), send: (p, ops) => api.sendOps(p, ops) }), [api])

  const sync = useCallback(async (): Promise<void> => {
    if (syncing.current) {
      syncAgain.current = true
      return
    }
    syncing.current = true
    try {
      do {
        syncAgain.current = false
        const start = stateRef.current
        if (start === null) break
        during.current = []
        const result = await runSync(start, port, newId, new Date())
        const latest = stateRef.current
        if (latest === null || latest.progress.pair !== start.progress.pair) break
        const late = during.current
        during.current = []
        commit({
          progress: adoptRemote(latest.progress, result.state.progress, late),
          outbox: [...result.state.outbox, ...late],
        })
        const pending = result.error !== null || result.state.outbox.length > 0
        setSyncPending(pending)
        if (result.error instanceof AppNeedsUpdate) setNeedsUpdate(true)
        if (result.error !== null) logger.warn('language-practice', 'progress kept on the phone; the hub did not take it', { error: messageOf(result.error) })
      } while (syncAgain.current)
    } finally {
      syncing.current = false
    }
  }, [port, newId, commit])

  useEffect(() => {
    if (!ready || pair === null) {
      stateRef.current = null
      saved.current = null
      setProgress(null)
      return
    }
    let alive = true
    void (async () => {
      const loaded = await loadPair(store.current, pair, new Date(), deviceTimeZone(), newId)
      if (!alive) return
      setNeedsUpdate(loaded.newerVersion)
      // A document from a newer app is not ours to rewrite: it stays on the phone exactly as it is.
      if (loaded.newerVersion) {
        stateRef.current = null
        saved.current = null
        setProgress(null)
        return
      }
      stateRef.current = loaded.state
      setProgress(loaded.state.progress)
      if (loaded.migrate) {
        // Every new key is written, the raw copy included, before one old key goes; a failure keeps them all.
        const moved = await migrateLegacy(store.current, pair, loaded, (message) => logger.warn('language-practice', message, {}))
        saved.current = moved ? loaded.state : null
      } else {
        saved.current = loaded.state
        if (loaded.keepRaw !== null) {
          // Anything this build could not read whole is kept as it was, and awaited like any other write.
          const raw = loaded.keepRaw
          await store.current.setItem(rawKeyOf(pair, raw), raw).catch((error: unknown) => logger.warn('language-practice', 'could not keep the raw copy of the progress', { error: messageOf(error) }))
          logger.warn('language-practice', 'the progress on the phone was not in this build\'s shape; the raw copy is kept', {})
        }
      }
      await sync()
      const current = stateRef.current
      const zone = deviceTimeZone()
      if (alive && current !== null && current.progress.reminder.enabled && current.progress.reminder.timeZone !== zone) {
        commit(applyLocalChange(current, setReminder(current.progress, { ...current.progress.reminder, timeZone: zone }, new Date()), newId))
        void sync()
      }
    })().catch((error: unknown) => logger.warn('language-practice', 'working from the progress on the phone', { error: messageOf(error) }))
    return () => {
      alive = false
    }
  }, [ready, pair, commit, sync, newId])

  const update = useCallback(
    (change: ProgressUpdate): void => {
      const current = stateRef.current
      if (current === null) return
      const next = applyLocalChange(current, change(current.progress, new Date()), newId)
      if (syncing.current) during.current = [...during.current, ...next.outbox.slice(current.outbox.length)]
      commit(next)
      void sync()
    },
    [commit, sync, newId],
  )

  const choosePair = useCallback(
    (next: string): void => {
      const previous = pair
      setChosen(next)
      writeKey(KEY_PAIR, next)
      if (previous === null || previous === next) return
      // The hub is the authority: the old pair leaves the phone only once the hub has taken every change of it.
      writes.current = writes.current.then(() =>
        leavePair(store.current, previous, port, newId, new Date(), deviceTimeZone()).then(
          (removed) => logger.info('language-practice', removed ? `${previous} is on the hub only now` : `${previous} stays on the phone until the hub has taken it`, {}),
          (error: unknown) => logger.warn('language-practice', `could not leave ${previous}`, { error: messageOf(error) }),
        ),
      )
    },
    [pair, writeKey, port, newId],
  )

  const loadPlacement = useCallback(async (): Promise<PlacementTest | null> => {
    if (pair === null) return null
    if (catalog !== null && !catalog.placements.some((p) => p.pair === pair)) return null
    return api.placement(pair)
  }, [api, pair, catalog])

  const readIdioms = useCallback((entry: CatalogLevel): Promise<IdiomDeck | null> => loadIdioms(entry, api.files, decks.current), [api])

  const value = useMemo<Practice>(
    () => ({ ready, api, catalog, content, modules, pair, pairs, progress, syncPending, saveFailed, needsUpdate, choosePair, retryContent, update, loadPlacement, loadIdioms: readIdioms }),
    [ready, api, catalog, content, modules, pair, pairs, progress, syncPending, saveFailed, needsUpdate, choosePair, retryContent, update, loadPlacement, readIdioms],
  )
  return <PracticeContext.Provider value={value}>{children}</PracticeContext.Provider>
}
