import { useEffect, useMemo, useRef, useState } from 'react'
import { logger } from '@dominevo/viewer-kit'
import type { Idiom, Level } from '../../shared/content-schema.js'
import { answersOfScope, deckStateOf, readDeck, type DeckAnswer, type DeckState, type LevelDeck } from '../model/review/idiom-list.js'
import { usePractice } from '../practice.js'

export interface IdiomDecks {
  readonly state: DeckState
  readonly idioms: readonly Idiom[]
  /** The levels whose deck could not be read (offline, damaged): said, never silently left out. */
  readonly failed: readonly Level[]
  readonly retry: () => void
}

/** The idiom decks of every level of the active pair: each level answers on its own, and the screen tells loading, failed, partial, empty and ready apart. */
export function useIdiomDecks(pair: string): IdiomDecks {
  const { catalog, loadIdioms } = usePractice()
  const entries = useMemo(() => (catalog?.levels ?? []).filter((l) => l.pair === pair), [catalog, pair])
  const load = useRef(loadIdioms)
  load.current = loadIdioms
  const key = entries.map((e) => e.level).join(',')
  const [attempt, setAttempt] = useState(0)
  // Every answer carries the pair, levels and try it was asked for: one that belongs to another is not read, so a pair change never shows the old pair's idioms.
  const scope = `${pair}|${key}|${attempt}`
  const [stored, setStored] = useState<{ readonly scope: string; readonly byLevel: Readonly<Record<string, DeckAnswer>> }>({ scope, byLevel: {} })
  const answers = answersOfScope(stored, scope)
  useEffect(() => {
    let alive = true
    setStored({ scope, byLevel: {} })
    for (const entry of entries) {
      void readDeck(load.current, entry).then(({ answer, error }) => {
        if (error !== null) logger.warn('language-practice', `the idioms of ${entry.level} could not be read`, { error })
        if (alive) setStored((s) => (s.scope === scope ? { scope, byLevel: { ...s.byLevel, [entry.level]: answer } } : s))
      })
    }
    return () => {
      alive = false
    }
  }, [scope]) // eslint-disable-line react-hooks/exhaustive-deps -- the levels, not the catalog object: a new object of the same levels must not read the decks again
  const levels: readonly LevelDeck[] = entries.map((e) => ({ level: e.level, result: answers[e.level]?.result ?? 'pending' }))
  const state: DeckState = catalog === null ? 'loading' : deckStateOf(levels)
  const idioms = entries.flatMap((e) => answers[e.level]?.idioms ?? [])
  return { state, idioms, failed: levels.filter((l) => l.result === 'failed').map((l) => l.level), retry: () => setAttempt((n) => n + 1) }
}
