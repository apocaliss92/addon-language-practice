import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { z } from 'zod'
import { advanceJob, JOB_QUEUED, logger, useKitStorage, type JobState } from '@dominevo/viewer-kit'
import { CatalogSchema, ContentModuleSchema, PlacementTestSchema, type Catalog, type CatalogModule, type ContentModule, type PlacementTest } from '../shared/content-schema.js'
import { emptyProgress, setReminder, type Progress } from '../shared/progress.js'
import { ProgressOpSchema, type ProgressOp } from '../shared/progress-ops.js'
import { fingerprint, readProgress } from '../shared/progress-read.js'
import { adoptRemote, applyLocalChange, runSync, type SyncPort, type SyncState } from '../shared/sync.js'
import { deviceTimeZone } from '../shared/time-zone.js'
import { useLanguageApi, type LanguageApi } from './api.js'
import { activePair, parseStored } from './model/stored.js'

const NAMESPACE = 'language-practice'
const KEY_CATALOG = 'catalog'
const KEY_IDS = 'ids'
const KEY_PAIR = 'pair'
const KEY_WIFI = 'wifi-only'
const keyModule = (id: string): string => `module:${id}`
const keyPlacement = (pair: string): string => `placement:${pair}`
const keyProgress = (pair: string): string => `progress:${pair}`
const keyOutbox = (pair: string): string => `outbox:${pair}`
/** The raw copy of a stored progress that could not be read whole, kept before anything is written over it. */
const keyDamaged = (pair: string, raw: string): string => `progress-raw:${pair}:${fingerprint(raw)}`

const IdsSchema = z.array(z.string())

export type ProgressUpdate = (progress: Progress, now: Date) => Progress

export interface Practice {
  /** `false` until the device storage has been read: not-yet-known is never "nothing downloaded". */
  readonly ready: boolean
  readonly api: LanguageApi
  readonly catalog: Catalog | null
  readonly catalogError: string | null
  readonly modules: readonly ContentModule[]
  readonly jobs: Readonly<Record<string, JobState>>
  readonly pair: string | null
  readonly pairs: readonly string[]
  readonly progress: Progress | null
  /** The progress is saved on this phone but the hub has not confirmed it yet. */
  readonly syncPending: boolean
  readonly wifiOnly: boolean
  readonly choosePair: (pair: string) => void
  readonly setWifiOnly: (value: boolean) => void
  readonly refreshCatalog: () => Promise<void>
  readonly download: (entry: CatalogModule) => Promise<void>
  readonly remove: (entry: CatalogModule) => Promise<void>
  readonly update: (change: ProgressUpdate) => void
  /** The placement test of the active pair, from this phone or (when online) the hub. */
  readonly loadPlacement: () => Promise<PlacementTest | null>
}

const PracticeContext = createContext<Practice | null>(null)

export function usePractice(): Practice {
  const value = useContext(PracticeContext)
  if (value === null) throw new Error('usePractice outside the PracticeProvider')
  return value
}

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error))

/**
 * The app's state: what is on the device (catalog, downloaded modules, progress per language pair) and its
 * sync with the hub. The phone is the first copy: progress is written to storage before anything is sent,
 * every change is queued as small operations (`outbox`, also on the phone) and a send that fails leaves `syncPending` set; the next sync merges the hub's copy in (`runSync`).
 * One provider above `AppSections`, so every section sees the same state.
 */
export function PracticeProvider({ children }: { readonly children: ReactNode }): React.JSX.Element {
  const api = useLanguageApi()
  const storage = useKitStorage(NAMESPACE)
  const store = useRef(storage)
  store.current = storage

  const [ready, setReady] = useState(false)
  const [catalog, setCatalog] = useState<Catalog | null>(null)
  const [catalogError, setCatalogError] = useState<string | null>(null)
  const [modules, setModules] = useState<readonly ContentModule[]>([])
  const [jobs, setJobs] = useState<Readonly<Record<string, JobState>>>({})
  const [chosen, setChosen] = useState<string | null>(null)
  const [wifiOnly, setWifiOnlyState] = useState(true)
  const [progress, setProgress] = useState<Progress | null>(null)
  const [syncPending, setSyncPending] = useState(false)

  const pairs = useMemo(() => [...new Set(modules.map((m) => `${m.from}-${m.to}`))], [modules])
  const pair = activePair(chosen, pairs)

  const writeKey = useCallback((key: string, value: string): void => {
    store.current.setItem(key, value).catch((error: unknown) => logger.warn('language-practice', `could not save ${key}`, { error: messageOf(error) }))
  }, [])

  // 1. read the device
  useEffect(() => {
    if (!storage.ready) return
    let alive = true
    void (async () => {
      const ids = parseStored(IdsSchema, await storage.getItem(KEY_IDS)) ?? []
      const loaded: ContentModule[] = []
      for (const id of ids) {
        const module = parseStored(ContentModuleSchema, await storage.getItem(keyModule(id)))
        if (module !== null) loaded.push(module)
      }
      const cached = parseStored(CatalogSchema, await storage.getItem(KEY_CATALOG))
      const pairName = await storage.getItem(KEY_PAIR)
      const wifi = await storage.getItem(KEY_WIFI)
      if (!alive) return
      setModules(loaded)
      setCatalog(cached)
      setChosen(pairName)
      setWifiOnlyState(wifi !== 'false')
      setReady(true)
    })().catch((error: unknown) => {
      logger.warn('language-practice', 'could not read the device storage', { error: messageOf(error) })
      if (alive) setReady(true)
    })
    return () => {
      alive = false
    }
  }, [storage.ready])

  const refreshCatalog = useCallback(async (): Promise<void> => {
    try {
      const fresh = await api.catalog()
      setCatalog(fresh)
      setCatalogError(null)
      writeKey(KEY_CATALOG, JSON.stringify(fresh))
    } catch (error: unknown) {
      setCatalogError(messageOf(error))
    }
  }, [api, writeKey])

  useEffect(() => {
    if (ready) void refreshCatalog()
  }, [ready, refreshCatalog])

  // 2. the progress of the active pair: phone first, then synced with the hub as small operations
  const stateRef = useRef<SyncState | null>(null)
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

  const commit = useCallback(
    (next: SyncState): void => {
      stateRef.current = next
      setProgress(next.progress)
      writeKey(keyProgress(next.progress.pair), JSON.stringify(next.progress))
      writeKey(keyOutbox(next.progress.pair), JSON.stringify(next.outbox))
    },
    [writeKey],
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
        if (result.error !== null) logger.warn('language-practice', 'progress kept on the phone; the hub did not take it', { error: messageOf(result.error) })
      } while (syncAgain.current)
    } finally {
      syncing.current = false
    }
  }, [port, newId, commit])

  useEffect(() => {
    if (!ready || pair === null) {
      stateRef.current = null
      setProgress(null)
      return
    }
    let alive = true
    void (async () => {
      const rawProgress = await store.current.getItem(keyProgress(pair))
      let parsed: unknown = null
      try {
        parsed = rawProgress === null ? null : JSON.parse(rawProgress)
      } catch {
        parsed = null
      }
      const read = rawProgress === null ? null : readProgress(parsed, pair, new Date())
      // Anything this build could not read whole is kept as it was, then the readable part carries on.
      if (rawProgress !== null && (read === null || read.dropped.length > 0)) {
        writeKey(keyDamaged(pair, rawProgress), rawProgress)
        logger.warn('language-practice', 'part of the progress on the phone was unreadable; the raw copy is kept', {})
      }
      const rawOutbox = await store.current.getItem(keyOutbox(pair))
      const queued: ProgressOp[] = []
      try {
        const list: unknown = rawOutbox === null ? [] : JSON.parse(rawOutbox)
        for (const entry of Array.isArray(list) ? list : []) {
          const op = ProgressOpSchema.safeParse(entry)
          if (op.success) queued.push(op.data)
        }
      } catch {
        // An unreadable queue is rebuilt by the next sync from what the hub lacks.
      }
      if (!alive) return
      const local = read === null ? emptyProgress(pair, new Date()) : read.progress
      commit({ progress: local, outbox: queued })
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
  }, [ready, pair, commit, sync, newId, writeKey])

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
      setChosen(next)
      writeKey(KEY_PAIR, next)
    },
    [writeKey],
  )

  const setWifiOnly = useCallback(
    (value: boolean): void => {
      setWifiOnlyState(value)
      writeKey(KEY_WIFI, String(value))
    },
    [writeKey],
  )

  // 3. downloads
  const setJob = useCallback((id: string, event: Parameters<typeof advanceJob>[1]): void => {
    setJobs((all) => ({ ...all, [id]: advanceJob(all[id] ?? JOB_QUEUED, event) }))
  }, [])

  const saveIds = useCallback(
    (list: readonly ContentModule[]): void => writeKey(KEY_IDS, JSON.stringify(list.map((m) => m.id))),
    [writeKey],
  )

  const download = useCallback(
    async (entry: CatalogModule): Promise<void> => {
      setJobs((all) => ({ ...all, [entry.id]: JOB_QUEUED }))
      setJob(entry.id, { type: 'start' })
      try {
        const got = await api.module(entry.id)
        const placementId = `${entry.from}-${entry.to}`
        if (catalog?.placements.some((p) => p.id === placementId) === true) {
          const placement = await api.placement(placementId)
          writeKey(keyPlacement(placementId), placement.text)
        }
        await store.current.setItem(keyModule(entry.id), got.text)
        setModules((all) => {
          const next = [...all.filter((m) => m.id !== got.module.id), got.module]
          saveIds(next)
          return next
        })
        setJob(entry.id, { type: 'succeed' })
      } catch (error: unknown) {
        setJob(entry.id, { type: 'fail', error: { name: error instanceof Error ? error.name : 'Error', message: messageOf(error) } })
      }
    },
    [api, catalog, saveIds, setJob, writeKey],
  )

  const remove = useCallback(
    async (entry: CatalogModule): Promise<void> => {
      await store.current.removeItem(keyModule(entry.id))
      setModules((all) => {
        const next = all.filter((m) => m.id !== entry.id)
        saveIds(next)
        return next
      })
      setJobs((all) => {
        const { [entry.id]: _gone, ...rest } = all
        return rest
      })
    },
    [saveIds],
  )

  const loadPlacement = useCallback(async (): Promise<PlacementTest | null> => {
    if (pair === null) return null
    const stored = parseStored(PlacementTestSchema, await store.current.getItem(keyPlacement(pair)))
    if (stored !== null) return stored
    const fetched = await api.placement(pair)
    writeKey(keyPlacement(pair), fetched.text)
    return fetched.test
  }, [api, pair, writeKey])

  const value = useMemo<Practice>(
    () => ({ ready, api, catalog, catalogError, modules, jobs, pair, pairs, progress, syncPending, wifiOnly, choosePair, setWifiOnly, refreshCatalog, download, remove, update, loadPlacement }),
    [ready, api, catalog, catalogError, modules, jobs, pair, pairs, progress, syncPending, wifiOnly, choosePair, setWifiOnly, refreshCatalog, download, remove, update, loadPlacement],
  )
  return <PracticeContext.Provider value={value}>{children}</PracticeContext.Provider>
}
