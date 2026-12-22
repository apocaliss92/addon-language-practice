import { useEffect, useMemo, useRef, useState } from 'react'
import { logger } from '@dominevo/viewer-kit'
import type { Idiom, Level } from '../../shared/content-schema.js'
import { deckStateOf, type DeckResult, type DeckState, type LevelDeck } from '../model/review/idiom-list.js'
import { usePractice } from '../practice.js'

interface Answer {
  readonly result: DeckResult
  readonly idioms: readonly Idiom[]
}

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
  const [answers, setAnswers] = useState<Readonly<Record<string, Answer>>>({})
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let alive = true
    setAnswers({})
    for (const entry of entries) {
      load.current(entry).then(
        (deck) => alive && setAnswers((a) => ({ ...a, [entry.level]: deck === null ? { result: 'none', idioms: [] } : { result: 'deck', idioms: deck.idioms } })),
        (error: unknown) => {
          logger.warn('language-practice', `the idioms of ${entry.level} could not be read`, { error: error instanceof Error ? error.message : String(error) })
          if (alive) setAnswers((a) => ({ ...a, [entry.level]: { result: 'failed', idioms: [] } }))
        },
      )
    }
    return () => {
      alive = false
    }
  }, [key, pair, attempt]) // the levels, not the catalog object: a new object of the same levels must not read the decks again
  const levels: readonly LevelDeck[] = entries.map((e) => ({ level: e.level, result: answers[e.level]?.result ?? 'pending' }))
  const state: DeckState = catalog === null ? 'loading' : deckStateOf(levels)
  const idioms = entries.flatMap((e) => answers[e.level]?.idioms ?? [])
  return { state, idioms, failed: levels.filter((l) => l.result === 'failed').map((l) => l.level), retry: () => setAttempt((n) => n + 1) }
}
