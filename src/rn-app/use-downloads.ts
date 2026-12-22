import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { logger, useKitNetwork } from '@dominevo/viewer-kit'
import type { UnitFile } from '../shared/content-schema.js'
import type { ContentCache } from './model/content-cache.js'
import { downloadState, nextToStart, type DownloadState, type LinkKind, type UnitRef } from './model/downloads.js'
import type { LevelFetchers } from './model/level-loader.js'

export interface Downloads {
  /** Hashes of the unit files on the phone. */
  readonly kept: ReadonlySet<string>
  readonly active: UnitRef | null
  readonly queue: readonly UnitRef[]
  /** The link the device is on; null until the platform answers. */
  readonly link: LinkKind | null
  /** The last download that did not land: no space on the phone, or the hub did not answer. Cleared by the next one. */
  readonly failure: 'space' | 'network' | null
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
  const [kept, setKept] = useState<ReadonlySet<string>>(new Set())
  const [queue, setQueue] = useState<readonly UnitRef[]>([])
  const [active, setActive] = useState<UnitRef | null>(null)
  const [failure, setFailure] = useState<'space' | 'network' | null>(null)
  const cancelled = useRef(new Set<string>())
  const hashes = useMemo(() => listed.map((ref) => ref.hash), [listed])

  const refresh = useCallback(async (): Promise<void> => {
    if (cache !== null) setKept(await cache.keptUnits(hashes))
  }, [cache, hashes])
  useEffect(() => {
    void refresh()
  }, [refresh])

  useEffect(() => {
    if (cache === null) return
    const next = nextToStart(
      queue.map((ref) => ref.hash),
      active === null ? null : active.hash,
      link,
    )
    const ref = queue.find((q) => q.hash === next)
    if (ref === undefined) return
    setActive(ref)
    void (async () => {
      let result: 'space' | 'network' | null = null
      try {
        const unit = await online.unit(ref.entry, ref.id)
        if (!cancelled.current.has(ref.hash) && !(await cache.write('unit', ref.hash, JSON.stringify(unit)))) result = 'space'
      } catch (error) {
        logger.warn('language-practice', 'could not download a unit', { unit: ref.id, error: error instanceof Error ? error.message : String(error) })
        result = 'network'
      }
      cancelled.current.delete(ref.hash)
      setFailure(result)
      setQueue((q) => q.filter((item) => item.hash !== ref.hash))
      setActive(null)
      await refresh()
    })()
  }, [queue, active, link, cache, online, refresh])

  const stateOf = useCallback(
    (ref: UnitRef): DownloadState => downloadState({ kept: kept.has(ref.hash), active: active?.hash === ref.hash, queued: queue.some((q) => q.hash === ref.hash), link }),
    [kept, active, queue, link],
  )
  if (cache === null) return null
  return {
    kept,
    active,
    queue,
    link,
    failure,
    stateOf,
    download: (refs) => setQueue((q) => [...q, ...refs.filter((ref) => !kept.has(ref.hash) && !q.some((item) => item.hash === ref.hash))]),
    cancel: (ref) => {
      if (active?.hash === ref.hash) cancelled.current.add(ref.hash)
      setQueue((q) => q.filter((item) => item.hash !== ref.hash))
    },
    remove: (ref) => {
      void cache.remove('unit', ref.hash).then(refresh)
    },
    keep: (ref, unit) => {
      if (kept.has(ref.hash)) return
      void cache.write('unit', ref.hash, JSON.stringify(unit)).then((ok) => {
        if (!ok) setFailure('space')
        return refresh()
      })
    },
  }
}
