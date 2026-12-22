import { useCallback, useEffect, useRef, useState } from 'react'
import { logger, useKitStorage } from '@dominevo/viewer-kit'
import type { ReviewMinutes } from '../../shared/progress.js'
import { parseLength, serialiseLength, type TodayLength } from '../model/today/length.js'

const NAMESPACE = 'language-practice'
const KEY_DEVICE = 'review-device'
const lengthKey = (pair: string): string => `today-length:${pair}`

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error))

export interface PhoneState {
  /** The id this phone writes its review minutes under; null until it is read (then nothing is recorded). */
  readonly deviceId: string | null
  /** The length chosen in Today for one day; kept on this phone only. */
  readonly length: TodayLength | null
  readonly setLength: (day: string, minutes: ReviewMinutes) => void
}

/** What only this phone keeps for the daily review: its id, and the length chosen for today. Neither goes to the hub. */
export function usePhoneState(pair: string | null): PhoneState {
  const storage = useKitStorage(NAMESPACE)
  const [deviceId, setDeviceId] = useState<string | null>(null)
  const [length, setLengthState] = useState<TodayLength | null>(null)
  const chosen = useRef(false)
  const ready = storage.ready

  useEffect(() => {
    if (!ready) return
    let alive = true
    void (async () => {
      const known = await storage.getItem(KEY_DEVICE)
      const id = known ?? `p${Math.random().toString(36).slice(2, 10)}`
      if (known === null) await storage.setItem(KEY_DEVICE, id)
      if (alive) setDeviceId(id)
    })().catch((error: unknown) => logger.warn(NAMESPACE, 'could not read the review device id', { error: messageOf(error) }))
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready])

  useEffect(() => {
    if (!ready || pair === null) return
    let alive = true
    chosen.current = false
    storage.getItem(lengthKey(pair)).then(
      (text) => {
        // A length chosen before this read came back is newer than what was stored.
        if (alive && !chosen.current) setLengthState(parseLength(text))
      },
      (error: unknown) => logger.warn(NAMESPACE, 'could not read the length of today', { error: messageOf(error) }),
    )
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, pair])

  const setLength = useCallback(
    (day: string, minutes: ReviewMinutes): void => {
      if (pair === null) return
      const next: TodayLength = { day, minutes }
      chosen.current = true
      setLengthState(next)
      storage.setItem(lengthKey(pair), serialiseLength(next)).catch((error: unknown) => logger.warn(NAMESPACE, 'could not save the length of today', { error: messageOf(error) }))
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pair, storage.ready],
  )
  return { deviceId, length, setLength }
}
