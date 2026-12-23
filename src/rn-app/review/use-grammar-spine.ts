import { useEffect, useState } from 'react'
import { logger } from '@dominevo/viewer-kit'
import { usePractice } from '../practice.js'

const NO_LABELS: ReadonlyMap<string, string> = new Map()

/**
 * The labels of the grammar points of the active pair, by tag (`grammar.json`, in the known language). Empty while the hub has
 * not answered, when the pair has no spine, and when it cannot be read: a topic then carries its lesson's own written point.
 */
export function useGrammarLabels(): ReadonlyMap<string, string> {
  const { api, catalog, pair } = usePractice()
  const listed = catalog === null || pair === null ? null : catalog.grammars.some((g) => g.pair === pair)
  const [labels, setLabels] = useState<{ readonly pair: string; readonly byTag: ReadonlyMap<string, string> } | null>(null)
  useEffect(() => {
    if (pair === null || listed !== true) return undefined
    let current = true
    api.grammar(pair).then(
      (spine) => current && setLabels({ pair, byTag: new Map(spine.points.map((point): [string, string] => [point.tag, point.label])) }),
      (error: unknown) => logger.warn('language-practice', `the grammar points of ${pair} could not be read`, { error: error instanceof Error ? error.message : String(error) }),
    )
    return () => {
      current = false
    }
  }, [api, pair, listed])
  return labels !== null && labels.pair === pair ? labels.byTag : NO_LABELS
}
