import { useEffect, useRef, useState } from 'react'
import { logger } from '@dominevo/viewer-kit'
import type { Rating } from '../../shared/fsrs.js'
import type { SkillGroup } from '../model/session.js'
import { firstClaim, settleTurn, type Turn } from '../model/today/run.js'

const NAMESPACE = 'language-practice'

export interface TurnQueueOptions {
  /** The sitting's name in the log lines (`the review`, `free training`). */
  readonly who: string
  readonly day: string
  /** False when the content of a turn is not on this phone any more: the turn is passed over, with a log line, never asked. */
  readonly known: (turn: Turn) => boolean
  /** The skill group of an exercise turn, or null for a card. A group the learner skipped is passed over. */
  readonly groupOf: (turn: Turn) => SkillGroup | null
  /** A turn was passed over because its group was skipped: the sitting stores it as skipped. */
  readonly onHeld: (turn: Turn) => void
  /** Called once per turn the learner settled (not for a repeated tap on it, nor a turn that was passed over). */
  readonly onSettled?: () => void
}

export interface TurnQueue {
  readonly queue: readonly Turn[]
  readonly head: Turn | undefined
  /** True while the head is a turn whose group was skipped or whose content is gone: nothing is shown for it. */
  readonly passing: boolean
  readonly held: boolean
  /** True the first time `what` is claimed for the head turn: a double tap rates, stores or skips once. */
  readonly claim: (what: string) => boolean
  /** Settle the head turn (a card rated No comes back once, at the end of its group). A second call for the same turn does nothing. */
  readonly next: (rating: Rating | null) => void
  readonly skipGroup: (group: SkillGroup) => void
}

/** The queue of a sitting: taken once, settled one turn at a time, each action on a turn happening once. Shared by the daily review and free training. */
export function useTurnQueue(turns: readonly Turn[], options: TurnQueueOptions): TurnQueue {
  const [queue, setQueue] = useState<readonly Turn[]>(turns)
  const [skipped, setSkipped] = useState<readonly SkillGroup[]>([])
  const claimed = useRef(new Set<string>())
  const head = queue[0]
  const group = head === undefined ? null : options.groupOf(head)
  const unresolved = head !== undefined && !options.known(head)
  const held = !unresolved && group !== null && skipped.includes(group)

  const claim = (what: string): boolean => head !== undefined && firstClaim(claimed.current, what, head)
  const advance = (rating: Rating | null, answered: boolean): void => {
    if (head === undefined || !firstClaim(claimed.current, 'next', head)) return
    if (answered) options.onSettled?.()
    setQueue((q) => settleTurn(q, head, rating))
  }
  const next = (rating: Rating | null): void => advance(rating, true)

  // A turn whose content is gone (or whose group the learner skipped) is passed over, not asked.
  useEffect(() => {
    if (head === undefined) return
    if (unresolved) {
      logger.warn(NAMESPACE, `${options.who} passed over ${head.kind} ${head.id}: its content is not on this phone any more`, { day: options.day })
      advance(null, false)
    } else if (held) {
      if (claim('held')) options.onHeld(head)
      advance(null, false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unresolved, held, head?.id, head?.again])

  return { queue, head, passing: unresolved || held, held, claim, next, skipGroup: (g) => setSkipped((s) => [...s, g]) }
}
