import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { logger } from '@dominevo/viewer-kit'
import { useKitNetwork } from './kit.js'
import type { UnitFile } from '../shared/content-schema.js'
import type { ContentCache } from './model/content-cache.js'
import { INITIAL, queueStep, startable, wantsFile, type UnitStatus } from './model/download-queue.js'
import { downloadState, type DownloadState, type LinkKind, type UnitRef } from './model/downloads.js'
import type { WriteFailure } from './model/file-store.js'
import type { LevelFetchers } from './model/level-loader.js'

export type DownloadFailure = WriteFailure | 'network'

export interface Downloads {
  /** Hashes of the unit files on the phone (they read). */
  readonly kept: ReadonlySet<string>
  readonly active: UnitRef | null
  /** Waiting units, not the running one. */
  readonly queue: readonly UnitRef[]
  /** The link the device is on; null until the platform answers. */
  readonly link: LinkKind | null
  /** The last download that did not land, and why; cleared by the next one. */
  readonly failure: DownloadFailure | null
  stateOf(ref: UnitRef): DownloadState
  /** Waits for Wi-Fi when the link is cellular; starts at once on Wi-Fi. */
  download(refs: readonly UnitRef[]): void
  cancel(ref: UnitRef): void
  remove(ref: UnitRef): void
  /** A unit the learner opened is kept as it is, with no request. */
  keep(ref: UnitRef, unit: UnitFile): void
}

/** Which of the hub's unit files are on the phone, and the queue that brings more (one at a time, Wi-Fi only). Null where the host has no file system. */
export function useDownloads(cache: ContentCache | null, online: LevelFetchers, listed: readonly UnitRef[]): Downloads | null {
  const network = useKitNetwork()
  const link: LinkKind | null = network === null ? null : network.kind
  const [statuses, setStatuses] = useState<ReadonlyMap<string, UnitStatus>>(new Map())
  const [state, dispatch] = useReducer(queueStep, INITIAL)
  const [failure, setFailure] = useState<DownloadFailure | null>(null)
  const byHash = useMemo(() => new Map(listed.map((ref) => [ref.hash, ref])), [listed])
  const latest = useRef({ statuses, byHash, state })
  latest.current = { statuses, byHash, state }

  const look = useCallback(
    async (hashes: readonly string[]): Promise<void> => {
      if (cache === null || hashes.length === 0) return
      const seen = await cache.unitStatuses(hashes)
      setStatuses((prev) => new Map([...prev, ...seen]))
    },
    [cache],
  )
  // Each unit is looked at once; a download, a removal or a keep looks at its own file again.
  useEffect(() => {
    void look(listed.map((ref) => ref.hash).filter((hash) => !latest.current.statuses.has(hash)))
  }, [listed, look])

  const runningHash = startable(state, link)
  useEffect(() => {
    if (cache === null || runningHash === null) return
    const ref = latest.current.byHash.get(runningHash)
    if (ref === undefined) {
      dispatch({ kind: 'finish', hash: runningHash })
      return
    }
    dispatch({ kind: 'start', hash: runningHash })
    void (async () => {
      let result: DownloadFailure | null = null
      let unit: UnitFile | null = null
      try {
        unit = await online.unit(ref.entry, ref.id)
      } catch (error) {
        logger.warn('language-practice', 'could not download a unit', { unit: ref.id, error: error instanceof Error ? error.message : String(error) })
        result = 'network'
      }
      // A cancel while it ran discards the result, unless the unit was asked for again meanwhile.
      const wanted = !latest.current.state.discard
      dispatch({ kind: 'finish', hash: ref.hash })
      if (unit !== null && wanted) result = await cache.write('unit', ref.hash, JSON.stringify(unit))
      setFailure(result)
      await look([ref.hash])
    })()
  }, [runningHash, cache, online, look])
  const kept = useMemo(() => new Set([...statuses].filter(([, s]) => s === 'kept').map(([h]) => h)), [statuses])
  const queued = useMemo(() => state.queue.filter((h) => h !== state.active), [state])
  const stateOf = useCallback(
    (ref: UnitRef): DownloadState =>
      downloadState({ status: statuses.get(ref.hash) ?? 'unknown', active: state.active === ref.hash && !state.discard, queued: state.queue.includes(ref.hash), link }),
    [statuses, state, link],
  )
  if (cache === null) return null
  return {
    kept,
    active: state.active === null || state.discard ? null : (byHash.get(state.active) ?? null),
    queue: queued.flatMap((h) => byHash.get(h) ?? []),
    link,
    failure,
    stateOf,
    download: (refs) => dispatch({ kind: 'enqueue', hashes: refs.map((r) => r.hash), statuses }),
    cancel: (ref) => dispatch({ kind: 'cancel', hash: ref.hash }),
    remove: (ref) => {
      void cache.remove('unit', ref.hash).then(() => look([ref.hash]))
    },
    keep: (ref, unit) => {
      if (!wantsFile(statuses.get(ref.hash) ?? 'unknown')) return
      void cache.write('unit', ref.hash, JSON.stringify(unit)).then((why) => {
        if (why !== null) setFailure(why)
        return look([ref.hash])
      })
    },
  }
}
