import { useCallback, useEffect, useState } from 'react'
import { logger } from '@dominevo/viewer-kit'
import { spineViewOf, type SpineAnswer, type SpineView } from '../model/review/spine-state.js'
import { usePractice } from '../practice.js'

export interface GrammarSpine extends SpineView {
  /** Ask the hub again after a failure. */
  readonly retry: () => void
}

/**
 * The labels of the grammar points of the active pair, by tag (`grammar.json`, in the known language), and whether the hub
 * could not give them. Empty while the hub has not answered and when the pair has no spine; a topic then carries its lesson's
 * own written point. A failure is shown by the screen that wants the labels, with Retry.
 */
export function useGrammarSpine(): GrammarSpine {
  const { api, catalog, pair } = usePractice()
  const listed = catalog === null || pair === null ? null : catalog.grammars.some((g) => g.pair === pair)
  const [answer, setAnswer] = useState<SpineAnswer | null>(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (pair === null || listed !== true) return undefined
    let current = true
    api.grammar(pair).then(
      (spine) => current && setAnswer({ pair, kind: 'ready', byTag: new Map(spine.points.map((point): [string, string] => [point.tag, point.label])) }),
      (error: unknown) => {
        logger.warn('language-practice', `the grammar points of ${pair} could not be read`, { error: error instanceof Error ? error.message : String(error) })
        if (current) setAnswer({ pair, kind: 'failed' })
      },
    )
    return () => {
      current = false
    }
  }, [api, pair, listed, attempt])
  const retry = useCallback(() => {
    setAnswer(null)
    setAttempt((n) => n + 1)
  }, [])
  return { ...spineViewOf(answer, pair), retry }
}

/** The labels alone, for a screen that has a fallback and no room for an error. */
export function useGrammarLabels(): ReadonlyMap<string, string> {
  return useGrammarSpine().labels
}
