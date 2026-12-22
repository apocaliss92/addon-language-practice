import type { Rating } from '../../../shared/fsrs.js'
import { RATING } from '../../../shared/fsrs.js'
import type { GroupId, Plan } from './plan.js'

/** One turn of a sitting: an entry of the plan not done yet, or a card asked a second time. Free training has the one group 'free'. */
export interface Turn {
  readonly kind: 'card' | 'exercise'
  readonly id: string
  readonly group: GroupId | 'free'
  /** A card rated No comes back once, at the end of its group: this is that second turn. */
  readonly again: boolean
}

/** What is left of the plan, in the plan's order. Taken once, when the sitting starts: answering moves due dates, not the queue. */
export function turnsOf(plan: Plan): readonly Turn[] {
  return plan.groups.flatMap((group) => group.entries.filter((e) => !e.done).map((e): Turn => ({ kind: e.kind, id: e.id, group: group.id, again: false })))
}

/** The queue after the first turn was answered. A card rated No is put again at the end of its group, once. */
export function afterTurn(queue: readonly Turn[], rating: Rating | null): readonly Turn[] {
  const [head, ...rest] = queue
  if (head === undefined) return queue
  if (head.kind !== 'card' || rating !== RATING.again || head.again) return rest
  const lastOfGroup = rest.map((t) => t.group).lastIndexOf(head.group)
  const at = lastOfGroup + 1
  return [...rest.slice(0, at), { ...head, again: true }, ...rest.slice(at)]
}

/** The queue after `turn` was settled: unchanged when `turn` is no longer the first (a double tap settles it twice, and must not drop the next one). */
export function settleTurn(queue: readonly Turn[], turn: Turn, rating: Rating | null): readonly Turn[] {
  const [head] = queue
  return head !== undefined && sameTurn(head, turn) ? afterTurn(queue, rating) : queue
}

const sameTurn = (a: Turn, b: Turn): boolean => a.id === b.id && a.again === b.again

/** True the first time `what` is claimed for this turn, false after: a double tap rates, stores or skips once. */
export function firstClaim(claimed: Set<string>, what: string, turn: Turn): boolean {
  const key = `${what}:${turn.id}:${turn.again ? 'again' : 'first'}`
  if (claimed.has(key)) return false
  claimed.add(key)
  return true
}
