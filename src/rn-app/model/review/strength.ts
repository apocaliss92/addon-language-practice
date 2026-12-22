import type { StoredCard } from '../../../shared/progress.js'

/** How well a card is known, from what the scheduler holds: nothing tuned, only the days the memory is expected to last. */
export type Strength = 'new' | 'unsure' | 'good' | 'sure'

/** A memory that holds for a week is good; for a month, sure. */
const GOOD_DAYS = 7
const SURE_DAYS = 30

export function strengthOf(card: StoredCard | undefined): Strength {
  if (card === undefined || card.state === 'new') return 'new'
  if (card.state === 'relearning' || card.stability < GOOD_DAYS) return 'unsure'
  return card.stability < SURE_DAYS ? 'good' : 'sure'
}

/** What the idiom list calls an idiom: not met yet, still being asked, or held for a month. */
export type IdiomStatus = 'new' | 'review' | 'learned'

export function idiomStatusOf(strength: Strength): IdiomStatus {
  return strength === 'new' ? 'new' : strength === 'sure' ? 'learned' : 'review'
}
