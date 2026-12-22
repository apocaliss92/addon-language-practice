import type { Idiom, IdiomDeck } from '../../../shared/content-schema.js'
import { rankOf } from './plan.js'

/** The idiom a day shows: one fixed pick from the deck by pair and day, the same on every phone. */
export function idiomOfDay(deck: IdiomDeck | null, pair: string, day: string): Idiom | null {
  if (deck === null) return null
  const ranked = deck.idioms.toSorted((a, b) => rankOf(`${pair}|${day}|idiom`, a.id) - rankOf(`${pair}|${day}|idiom`, b.id) || (a.id < b.id ? -1 : 1))
  return ranked[0] ?? null
}
