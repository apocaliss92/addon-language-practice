import { useEffect, useRef, useState } from 'react'
import { logger } from '@dominevo/viewer-kit'
import type { PackAction, PackStatus } from '../../shared/dictionary/download.js'
import { packPolls, POLL_MS } from '../model/dictionary/pack-card.js'
import { usePractice } from '../practice.js'

const NAMESPACE = 'language-practice'
const said = (error: unknown): string => (error instanceof Error ? error.message : String(error))

export interface PackDownload {
  /** What the hub says of the packs of the pair and of their download; null while it has not said (or cannot be asked). */
  readonly status: PackStatus | null
  /** A step the person asked for. */
  readonly ask: (action: PackAction) => void
  /** A step was sent and the hub has not answered yet. */
  readonly asking: boolean
  /** The last step did not reach the hub. */
  readonly unreached: boolean
  /** The hub is at work and its last read failed: what is shown is what it last said, and it is being read again. */
  readonly stale: boolean
  /** Counts the times the packs of the pair came in or went away while the screen was open: what a search asks again on. */
  readonly changes: number
}

/**
 * The download of the full dictionary of a pair. Everything is the hub's: this reads its state when the
 * screen opens, again every `POLL_MS` only while the hub is looking or downloading, and sends it the steps
 * the person asks for. A read that fails while the hub is at work is said (`stale`) and tried again at the
 * next tick. Nothing is asked offline, and nothing here starts a download by itself.
 */
export function usePackDownload(pair: string, online: boolean): PackDownload {
  const { api } = usePractice()
  const [seen, setSeen] = useState<{ readonly pair: string; readonly status: PackStatus } | null>(null)
  const [asking, setAsking] = useState(false)
  const [unreached, setUnreached] = useState(false)
  const [stale, setStale] = useState(false)
  const [changes, setChanges] = useState(0)
  const status = seen !== null && seen.pair === pair && online ? seen.status : null
  const installed = useRef<boolean | null>(null)
  const take = (next: PackStatus): void => {
    if (installed.current !== null && installed.current !== next.installed) setChanges((n) => n + 1)
    installed.current = next.installed
    setStale(false)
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
        (error: unknown) => {
          logger.warn(NAMESPACE, `the state of the dictionary download of ${pair} could not be read from the hub`, { error: said(error) })
          if (current && polls) setStale(true)
        },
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
  return { status, ask, asking, unreached, stale: stale && polls && online, changes }
}
