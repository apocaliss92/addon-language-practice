import { dayKey, type StoredCard } from '../../../shared/progress.js'

/** True when the card falls due on `day` (a local day key) or before: the one rule the daily plan and free training share. */
export function isDueOn(card: Pick<StoredCard, 'due'>, day: string, zone: string): boolean {
  return dayKey(new Date(card.due), zone) <= day
}
