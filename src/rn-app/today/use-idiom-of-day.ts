import { useEffect, useState } from 'react'
import type { Idiom } from '../../shared/content-schema.js'
import { idiomOfDay } from '../model/today/idiom-of-day.js'
import { usePractice } from '../practice.js'

/** The idiom of the day for the learner's level, or null while the deck is read and when this level has none (or it cannot be read). */
export function useIdiomOfDay(pair: string, level: string | null, day: string): Idiom | null {
  const { catalog, loadIdioms } = usePractice()
  const [idiom, setIdiom] = useState<Idiom | null>(null)
  useEffect(() => {
    const entry = catalog?.levels.find((l) => l.pair === pair && l.level === level)
    if (entry === undefined) {
      setIdiom(null)
      return
    }
    let alive = true
    loadIdioms(entry).then(
      (deck) => alive && setIdiom(idiomOfDay(deck, pair, day)),
      () => alive && setIdiom(null),
    )
    return () => {
      alive = false
    }
  }, [catalog, loadIdioms, pair, level, day])
  return idiom
}
