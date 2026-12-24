import { useEffect, useRef, useState } from 'react'
import { logger } from '@dominevo/viewer-kit'

/** What a read gave: not answered yet, not readable (offline, damaged), or the value. */
export type Loaded<T> = { readonly state: 'loading' } | { readonly state: 'failed' } | { readonly state: 'ready'; readonly value: T }

export interface Loading<T> {
  readonly loaded: Loaded<T>
  readonly retry: () => void
}

/** Reads once for each `key`; an answer that belongs to another key, or to a try before the last, is not taken. */
export function useLoaded<T>(key: string, load: () => Promise<T>): Loading<T> {
  const latest = useRef(load)
  latest.current = load
  const [attempt, setAttempt] = useState(0)
  const scope = `${key}|${attempt}`
  const [stored, setStored] = useState<{ readonly scope: string; readonly loaded: Loaded<T> }>({ scope, loaded: { state: 'loading' } })
  useEffect(() => {
    let alive = true
    const keep = (loaded: Loaded<T>): void => {
      if (alive) setStored({ scope, loaded })
    }
    latest.current().then(
      (value) => keep({ state: 'ready', value }),
      (error: unknown) => {
        logger.warn('language-practice', `could not read ${key}`, { error: error instanceof Error ? error.message : String(error) })
        keep({ state: 'failed' })
      },
    )
    return () => {
      alive = false
    }
  }, [scope, key])
  return { loaded: stored.scope === scope ? stored.loaded : { state: 'loading' }, retry: () => setAttempt((n) => n + 1) }
}
