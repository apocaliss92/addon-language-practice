import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { logger, useKitStorage } from '@dominevo/viewer-kit'
import type { Catalog, CatalogLevel, IdiomDeck, LevelContent, LevelIndex, PlacementTest, UnitFile } from '../shared/content-schema.js'
import { MAX_DAILY_BLOCKS, observeDailyCuts, setReminder, type Progress } from '../shared/progress.js'
import type { ProgressOp } from '../shared/progress-ops.js'
import { applyIdMap, applyIdMapToOps, idMapOf } from '../shared/id-maps.js'
import { AppNeedsUpdate, adoptRemote, applyLocalChange, runSync, withCurrentIds, type SyncPort, type SyncState } from '../shared/sync.js'
import { deviceTimeZone } from '../shared/time-zone.js'
import { useLanguageApi, type LanguageApi } from './api.js'
import { ContentCache } from './model/content-cache.js'
import { cachedFetchers, catalogThroughCache } from './model/cached-fetchers.js'
import { unitRefsOf, type UnitRef } from './model/downloads.js'
import { useStoryShelf, type PairStories } from './use-story-shelf.js'
import { useDownloads, type Downloads } from './use-downloads.js'
import { useFileStore } from './use-file-store.js'
import { HashCache, catalogAskOf, contentStateOf, keepEqualLevels, loadIdioms, loadLevelsTolerant, type ContentProgress, type ContentState, type UnreadableLevel } from './model/level-loader.js'
import type { UnitGap } from './model/path.js'
import { hubBehind } from './model/save-notice.js'
import { PairWriter } from './model/pair-writer.js'
import { pairOwners } from './model/pair-owners.js'
import { cleanLeftovers, leavePair, loadPair } from './model/phone-store.js'
import { keysOf } from '../shared/layout.js'
import { useKitNetwork } from './kit.js'
import { activePair } from './model/stored.js'
import { reconcileChoice } from './model/choice.js'

const NAMESPACE = 'language-practice'
const KEY_PAIR = 'pair'
/** A pair that could not leave the phone is not tried again before this. */
const LEAVE_AGAIN_MS = 60_000

export type ProgressUpdate = (progress: Progress, now: Date) => Progress

export interface Practice {
  /** `false` until the device storage has been read: not-yet-known is never "nothing there". */
  readonly ready: boolean
  readonly api: LanguageApi
  readonly catalog: Catalog | null
  /** The content of the active pair, read online: still asking, the hub cannot be reached, the hub has nothing for it, or ready. */
  readonly content: ContentState
  /** Unit files (`<level>/<unit>`) that could not be read now; the rest of the level is open and a retry asks for these only. */
  readonly missingUnits: readonly string[]
  /** The units left out, by level id (`<pair>-<level>`), with their place in the level's list and why: damaged, or not fetched. */
  readonly gapsByLevel: Readonly<Record<string, readonly UnitGap[]>>
  /** Units on the phone and the download queue; null where the host has no file system (nothing can be kept). */
  readonly downloads: Downloads | null
  /** The stories of the active pair; null while the catalog is not read, or when it lists none. */
  readonly stories: PairStories | null
  /** Every unit of the active pair, with its size. */
  readonly unitRefs: readonly UnitRef[]
  /** The learner opened a lesson: its unit is kept on the phone as read, no request. */
  readonly keepUnitOf: (lessonId: string) => void
  /** The levels of the active pair (`content === 'ready'`). */
  readonly modules: readonly LevelContent[]
  /** Levels of the active pair the hub lists but this app cannot read; shown, never silently missing. */
  readonly unreadableLevels: readonly UnreadableLevel[]
  readonly pair: string | null
  readonly pairs: readonly string[]
  readonly progress: Progress | null
  /** The pair whose progress was last compared with the hub, or could not be: before that, a pair new to this phone looks empty. */
  readonly comparedPair: string | null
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

export interface PracticeProviderProps {
  readonly children: ReactNode
  /**
   * Serve this pair, whatever the learner has chosen: the review of a reminder about another language, drawn over the
   * app while a lesson of the chosen one may be open. The choice is neither read nor written, on the phone or on the hub.
   */
  readonly only?: string
}

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error))

/**
 * The app's state: the progress of the active language pair (on the phone, in shards) and its sync with the
 * hub, and the course content read online. The phone is the first copy of progress: it is written before
 * anything is sent, every change is queued as small operations (`outbox`, also on the phone) and a send that
 * fails leaves `syncPending` set; the next sync merges the hub's copy in (`runSync`). One provider above
 * `AppSections`, so every section sees the same state; a second one serves a review of another pair (`only`).
 */
export function PracticeProvider({ children, only }: PracticeProviderProps): React.JSX.Element {
  const api = useLanguageApi()
  const storage = useKitStorage(NAMESPACE)
  const store = useRef(storage)
  store.current = storage

  const files = useFileStore(NAMESPACE)
  const cache = useMemo(() => (files === null ? null : new ContentCache(files)), [files])
  const fetchers = useMemo(() => (cache === null ? api.files : cachedFetchers(api.files, cache)), [api, cache])

  const [ready, setReady] = useState(false)
  const [catalog, setCatalog] = useState<Catalog | null>(null)
  const [catalogAsk, setCatalogAsk] = useState<ContentProgress['catalog']>('pending')
  const [levelsAsk, setLevelsAsk] = useState<ContentProgress['levels']>('pending')
  const [modules, setModules] = useState<readonly LevelContent[]>([])
  /** The pair whose levels are on screen; a retry for the same pair keeps them. */
  const loadedPair = useRef<string | null>(null)
  const [missingUnits, setMissingUnits] = useState<readonly string[]>([])
  const [gapsByLevel, setGapsByLevel] = useState<Readonly<Record<string, readonly UnitGap[]>>>({})
  const [unreadableLevels, setUnreadableLevels] = useState<readonly UnreadableLevel[]>([])
  const [retry, setRetry] = useState(0)
  const [chosen, setChosen] = useState<string | null>(null)
  /** What this device held when it was read, and whether the person has chosen since: a late answer of the hub never overrides a choice made now. */
  const deviceChoice = useRef<string | null>(null)
  const chosenNow = useRef(false)
  const [progress, setProgress] = useState<Progress | null>(null)
  const [comparedPair, setComparedPair] = useState<string | null>(null)
  const [syncPending, setSyncPending] = useState(false)
  const [saveFailed, setSaveFailed] = useState(false)
  const [needsUpdate, setNeedsUpdate] = useState(false)

  const pairs = useMemo(() => [...new Set((catalog?.levels ?? []).map((l) => l.pair))], [catalog])
  // Progress lives on the phone: without the catalog the chosen pair still works.
  const pair = only ?? (pairs.length > 0 ? activePair(chosen, pairs) : chosen)

  const writeKey = useCallback((key: string, value: string): void => {
    store.current.setItem(key, value).catch((error: unknown) => logger.warn('language-practice', `could not save ${key}`, { error: messageOf(error) }))
  }, [])

  // 1. read the device
  useEffect(() => {
    if (!storage.ready) return
    if (only !== undefined) return setReady(true)
    let alive = true
    void (async () => {
      const pairName = await storage.getItem(KEY_PAIR)
      await cleanLeftovers(storage)
      if (!alive) return
      deviceChoice.current = pairName
      setChosen(pairName)
      setReady(true)
    })().catch((error: unknown) => {
      logger.warn('language-practice', 'could not read the device storage', { error: messageOf(error) })
      if (alive) setReady(true)
    })
    return () => {
      alive = false
    }
  }, [storage.ready, storage, only])

  // 1b. the choice belongs to the person: the hub keeps it, so a new phone, a new browser or a cleared storage opens on it too
  useEffect(() => {
    if (!ready || only !== undefined) return
    let alive = true
    api.choice().then(
      (hub) => {
        if (!alive || chosenNow.current) return
        const decision = reconcileChoice(deviceChoice.current, hub)
        if (decision.pair !== null && decision.writeToDevice) {
          setChosen(decision.pair)
          writeKey(KEY_PAIR, decision.pair)
        }
        if (decision.pair !== null && decision.sendToHub) api.chooseOnHub(decision.pair).catch((error: unknown) => logger.warn('language-practice', 'the hub did not keep the chosen language', { error: messageOf(error) }))
      },
      (error: unknown) => logger.warn('language-practice', 'could not ask the hub for the chosen language', { error: messageOf(error) }),
    )
    return () => {
      alive = false
    }
  }, [ready, api, writeKey, only])

  // 2. the content, online: the catalog, then the levels of the active pair; files are cached in memory by hash
  const indexes = useRef(new HashCache<LevelIndex>())
  const unitFiles = useRef(new HashCache<UnitFile>())
  const decks = useRef(new HashCache<IdiomDeck>())

  useEffect(() => {
    if (!ready) return
    let alive = true
    setCatalogAsk('pending')
    catalogThroughCache(() => api.catalog(), cache).then(
      (fresh) => {
        if (!alive) return
        setCatalog(fresh)
        setCatalogAsk('answered')
      },
      (error: unknown) => {
        logger.warn('language-practice', 'could not read the catalog', { error: messageOf(error) })
        if (!alive) return
        setCatalogAsk(catalogAskOf(error))
      },
    )
    return () => {
      alive = false
    }
  }, [ready, api, cache, retry])

  useEffect(() => {
    if (catalog === null || pair === null) {
      setModules([])
      loadedPair.current = null
      setUnreadableLevels([])
      setLevelsAsk(catalogAsk === 'answered' ? 'none' : 'pending')
      return
    }
    const mine = catalog.levels.filter((l) => l.pair === pair)
    if (mine.length === 0) {
      setModules([])
      loadedPair.current = null
      setUnreadableLevels([])
      setLevelsAsk('none')
      return
    }
    let alive = true
    // A retry keeps what is on screen: only a first load shows the spinner, so a lesson in progress is not thrown away.
    if (loadedPair.current !== pair) setLevelsAsk('pending')
    loadLevelsTolerant(mine, fetchers, indexes.current, unitFiles.current).then(({ loaded, unreadable, failed }) => {
      if (!alive) return
      for (const reason of failed) logger.warn('language-practice', 'could not read a level', { error: reason })
      if (unreadable.length > 0) logger.warn('language-practice', 'some levels cannot be read by this app', { levels: unreadable.map((u) => `${u.level}:${u.reason}`).join(',') })
      const absent = loaded.flatMap((l) => l.missing.map((unit) => `${l.content.id}/${unit}`))
      if (absent.length > 0) logger.warn('language-practice', 'some unit files could not be read; the rest of the level is open', { units: absent.join(',') })
      setMissingUnits(absent)
      setGapsByLevel(Object.fromEntries(loaded.filter((l) => l.gaps.length > 0).map((l) => [l.content.id, l.gaps])))
      setUnreadableLevels(unreadable)
      if (loaded.length === 0) {
        if (unreadable.length > 0 && failed.length === 0) {
          loadedPair.current = null
          setModules([])
          setLevelsAsk(unreadable.every((u) => u.reason === 'needs-newer-app') ? 'newer-app' : 'unreadable')
          return
        }
        // Nothing at all could be read: the hub is out of reach. What was loaded before stays usable.
        if (loadedPair.current !== pair) setLevelsAsk('failed')
        return
      }
      loadedPair.current = pair
      setModules((prev) => keepEqualLevels(prev, loaded.map((l) => l.content)))
      setLevelsAsk('loaded')
    })
    return () => {
      alive = false
    }
  }, [catalog, catalogAsk, pair, fetchers, retry])

  const content = contentStateOf({ catalog: catalogAsk, levels: levelsAsk })
  const retryContent = useCallback((): void => setRetry((n) => n + 1), [])

  // 3. the progress of the active pair: phone first, then synced with the hub as small operations
  const stateRef = useRef<SyncState | null>(null)
  /** What the phone holds for the active pair, as far as it is known; null before the first read and after a failed move. */
  const syncing = useRef(false)
  const syncAgain = useRef(false)
  const waitingLogged = useRef(0)
  /** Operations of changes made while a sync was in flight; the sync's result does not contain them. */
  const during = useRef<readonly ProgressOp[]>([])
  const deviceId = useRef(Math.random().toString(36).slice(2, 8))
  const counter = useRef(0)
  const newId = useCallback((): string => {
    counter.current += 1
    return `${deviceId.current}${Date.now().toString(36)}${counter.current.toString(36)}`
  }, [])

  const writer = useMemo(
    () =>
      new PairWriter(
        () => store.current,
        { warn: (message, fields) => logger.warn('language-practice', message, fields) },
        (landed, failed, next) => {
          setSaveFailed(!landed)
          if (landed) return
          // The queue on the phone cannot be trusted now: the next sync compares the whole document with the hub's.
          const latest = stateRef.current
          if (latest !== null && latest.dirty !== true && latest.progress.pair === next.progress.pair) stateRef.current = { ...latest, dirty: true }
          logger.warn('language-practice', 'the phone could not save the progress; it is kept in memory and sent to the hub', { keys: failed.join(',') })
        },
        () => {
          setSaveFailed(true)
          const latest = stateRef.current
          if (latest !== null && latest.dirty !== true) stateRef.current = { ...latest, dirty: true }
        },
      ),
    [],
  )
  // A pair another provider has taken over is that one's to write: a sync still under way here only sends.
  const save = useCallback((next: SyncState): void => {
    if (pairOwners.owns(next.progress.pair, writer)) writer.save(next)
  }, [writer])

  const commit = useCallback(
    (next: SyncState): void => {
      stateRef.current = next
      setProgress(next.progress)
      save(next)
    },
    [save],
  )

  const port = useMemo<SyncPort>(() => ({ fetch: (p, rev) => api.progress(p, rev), send: (p, ops) => api.sendOps(p, ops) }), [api])

  /** Sends what the phone still holds of a pair nobody is on, and takes it off the phone once the hub has all of it. */
  const leave = useCallback(
    (left: string, turn: number): Promise<boolean> =>
      leavePair(store.current, left, port, newId, new Date(), deviceTimeZone(), { run: (task) => writer.run(task), stillLeft: () => pairOwners.turnOf(left) === turn }).then(
        (removed) => {
          logger.info('language-practice', removed ? `${left} is on the hub only now` : `${left} stays on the phone until the hub has taken it`, {})
          return removed
        },
        (error: unknown) => {
          logger.warn('language-practice', `could not leave ${left}`, { error: messageOf(error) })
          return false
        },
      ),
    [port, newId, writer],
  )

  const others = useRef<readonly string[]>([])
  others.current = only === undefined ? pairs.filter((p) => p !== pair) : []
  const sweeping = useRef(false)
  /** The turn each other pair was found gone from the phone at, and when one that stayed was last tried. */
  const gone = useRef<ReadonlyMap<string, number>>(new Map())
  const triedAt = useRef<ReadonlyMap<string, number>>(new Map())
  /**
   * The hub answers: what was answered in another pair while it did not (a review from a reminder, a pair left) goes to
   * it now, without waiting for that pair to be opened again. A pair in use elsewhere is left alone.
   */
  const sendOthers = useCallback(async (): Promise<void> => {
    if (sweeping.current) return
    sweeping.current = true
    try {
      for (const other of others.current) {
        if (gone.current.get(other) === pairOwners.turnOf(other)) continue
        if (Date.now() - (triedAt.current.get(other) ?? 0) < LEAVE_AGAIN_MS) continue
        const turn = await pairOwners.claimIfFree(other, writer)
        if (turn === null) continue
        const held = (await store.current.getItem(keysOf(other).head)) !== null
        if (!held || (await leave(other, turn))) gone.current = new Map([...gone.current, [other, turn]])
        else triedAt.current = new Map([...triedAt.current, [other, Date.now()]])
      }
    } catch (error: unknown) {
      logger.warn('language-practice', 'could not send what the phone holds of the other languages', { error: messageOf(error) })
    } finally {
      sweeping.current = false
    }
  }, [leave, writer])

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
        // The pair changed meanwhile: this answer is of the one that was left, and the new one asked for its own turn (`syncAgain`).
        if (latest === null || latest.progress.pair !== start.progress.pair) continue
        const late = during.current
        during.current = []
        // What the phone held while the sync ran is moved to the current ids too, or the old ones would come back beside the new.
        const map = idMapOf(latest.progress.pair)
        commit({
          progress: adoptRemote(applyIdMap(latest.progress, map), result.state.progress, applyIdMapToOps(late, map)),
          outbox: [...result.state.outbox, ...applyIdMapToOps(late, map)],
          ...(result.state.dirty === true ? { dirty: true } : {}),
        })
        setComparedPair(start.progress.pair)
        // An unreachable hub with nothing queued leaves nothing at risk: only unsent answers are "not on the hub".
        const pending = hubBehind(result.state)
        setSyncPending(pending)
        if (result.error instanceof AppNeedsUpdate) setNeedsUpdate(true)
        if (result.rejected > 0) logger.warn('language-practice', 'the hub refused some changes for good; each was dropped alone, the rest landed', { rejected: String(result.rejected), reasons: result.refused.map((r) => `${r.op.op}: ${r.reason}`).join('; ') })
        // Said when the number changes, not at every sync against a hub that still cannot take them.
        if (result.error === null && result.waiting !== waitingLogged.current) {
          waitingLogged.current = result.waiting
          if (result.waiting > 0) logger.warn('language-practice', 'the hub does not take some kinds of change yet; they stay on this phone and are sent once it does', { waiting: String(result.waiting), kinds: [...new Set(result.state.outbox.map((op) => op.op))].join(', ') })
          else logger.info('language-practice', 'the hub now takes the changes that were waiting on this phone', {})
        }
        if (result.error === null) void sendOthers()
        if (result.error !== null) logger.warn('language-practice', 'progress kept on the phone; the hub did not take it', { error: messageOf(result.error) })
      } while (syncAgain.current)
    } finally {
      syncing.current = false
    }
  }, [port, newId, commit, sendOthers])

  // Back online: what waited on this phone goes now, not at the next answer.
  const offline = useKitNetwork()?.kind === 'offline'
  const wasOffline = useRef(offline)
  useEffect(() => {
    if (wasOffline.current && !offline) void sync()
    wasOffline.current = offline
  }, [offline, sync])

  useEffect(() => {
    if (!ready || pair === null) {
      stateRef.current = null
      writer.forget()
      setProgress(null)
      return
    }
    let alive = true
    void (async () => {
      await pairOwners.claim(pair, writer)
      if (!alive || !pairOwners.owns(pair, writer)) return
      const loaded = await loadPair(store.current, pair, new Date(), deviceTimeZone(), newId)
      if (!alive) return
      setNeedsUpdate(loaded.newerVersion)
      // A document from a newer app is not ours to rewrite: it stays on the phone exactly as it is.
      if (loaded.newerVersion) {
        stateRef.current = null
        writer.forget()
        setProgress(null)
        return
      }
      stateRef.current = loaded.state
      setProgress(loaded.state.progress)
      // The move and the raw copy are writes like any other: they run in the chain, before the first save of a change.
      await writer.setUp(pair, loaded)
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
      pairOwners.release(pair, writer)
    }
  }, [ready, pair, commit, sync, newId, writer])

  // The maps arrive with the catalog, after the progress was read from the phone: what it holds moves to the new ids now, and is saved.
  useEffect(() => {
    const current = stateRef.current
    if (current === null) return
    const moved = withCurrentIds(current, newId)
    if (moved !== current) commit(moved)
  }, [catalog, commit, newId])

  // A day of the review keeps at most 50 entries: what the cap removes is said, never dropped silently.
  useEffect(
    () =>
      observeDailyCuts((day, cut) => {
        logger.warn('language-practice', `the daily review of ${day} kept ${MAX_DAILY_BLOCKS} entries and cut ${cut.length}`, { day, cut: cut.length, wrong: cut.filter((id) => /^w\d+\//.test(id)).length })
      }),
    [],
  )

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
      if (only !== undefined) return
      const previous = pair
      chosenNow.current = true
      setChosen(next)
      writeKey(KEY_PAIR, next)
      api.chooseOnHub(next).catch((error: unknown) => logger.warn('language-practice', 'the hub did not keep the chosen language', { error: messageOf(error) }))
      if (previous === null || previous === next) return
      // The hub is the authority: the old pair leaves the phone only once the hub has taken every change of it.
      void leave(previous, pairOwners.turnOf(previous))
    },
    [pair, writeKey, api, leave, only],
  )

  const loadPlacement = useCallback(async (): Promise<PlacementTest | null> => {
    if (pair === null) return null
    if (catalog !== null && !catalog.placements.some((p) => p.pair === pair)) return null
    return api.placement(pair)
  }, [api, pair, catalog])

  const readIdioms = useCallback((entry: CatalogLevel): Promise<IdiomDeck | null> => loadIdioms(entry, fetchers, decks.current), [fetchers])

  const unitRefs = useMemo(() => unitRefsOf(catalog, pair, modules, gapsByLevel), [catalog, pair, modules, gapsByLevel])
  const downloads = useDownloads(cache, api.files, unitRefs)
  const stories = useStoryShelf(api.stories, cache, catalog, pair, unitRefs, downloads)
  const keepUnitOf = useCallback(
    (lessonId: string): void => {
      const unit = modules.flatMap((m) => m.units).find((u) => u.lessons.some((l) => l.id === lessonId))
      const ref = unitRefs.find((r) => r.id === unit?.id)
      if (unit !== undefined && ref !== undefined) downloads?.keep(ref, unit)
    },
    [modules, unitRefs, downloads],
  )

  const value = useMemo<Practice>(
    () => ({ ready, api, catalog, content, missingUnits, gapsByLevel, downloads, stories, unitRefs, keepUnitOf, modules, unreadableLevels, pair, pairs, progress, comparedPair, syncPending, saveFailed, needsUpdate, choosePair, retryContent, update, loadPlacement, loadIdioms: readIdioms }),
    [ready, api, catalog, content, missingUnits, gapsByLevel, downloads, stories, unitRefs, keepUnitOf, modules, unreadableLevels, pair, pairs, progress, comparedPair, syncPending, saveFailed, needsUpdate, choosePair, retryContent, update, loadPlacement, readIdioms],
  )
  return <PracticeContext.Provider value={value}>{children}</PracticeContext.Provider>
}
