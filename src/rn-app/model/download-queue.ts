/** The decisions of the download queue, pure: what is worth asking for, what runs next, what a cancel does. */
import { canDownloadOn, type LinkKind } from './downloads.js'

/** What the phone holds of a unit file: it parses (`kept`), it is not there or is damaged (`absent`, to be written again), or it could not be looked at (`unknown`). */
export type UnitStatus = 'kept' | 'absent' | 'unknown'

/** Only a file that reads is skipped: a damaged or unread one is written again by the next keep or download. */
export const wantsFile = (status: UnitStatus): boolean => status !== 'kept'

export interface QueueState {
  /** Waiting and running units by hash, in order; the running one stays until it ends. */
  readonly queue: readonly string[]
  readonly active: string | null
  /** The running unit was cancelled: its result is thrown away unless it was asked for again. */
  readonly discard: boolean
  /** After a `finish`: whether its result is to be kept. */
  readonly keep: boolean | null
}

export const INITIAL: QueueState = { queue: [], active: null, discard: false, keep: null }

export type QueueAction =
  | { readonly kind: 'enqueue'; readonly hashes: readonly string[]; readonly statuses: ReadonlyMap<string, UnitStatus> }
  | { readonly kind: 'cancel'; readonly hash: string }
  | { readonly kind: 'start'; readonly hash: string }
  | { readonly kind: 'finish'; readonly hash: string }

export function queueStep(state: QueueState, action: QueueAction): QueueState {
  switch (action.kind) {
    case 'enqueue': {
      const added = [...new Set(action.hashes)].filter((h) => !state.queue.includes(h) && wantsFile(action.statuses.get(h) ?? 'absent'))
      // A unit cancelled while it was still running and asked for again is the same download: its result is kept.
      const revived = state.active !== null && state.discard && action.hashes.includes(state.active)
      return { ...state, queue: [...state.queue, ...added], discard: revived ? false : state.discard, keep: null }
    }
    case 'cancel':
      return { ...state, queue: state.queue.filter((h) => h !== action.hash), discard: state.active === action.hash ? true : state.discard, keep: null }
    case 'start':
      return { ...state, active: action.hash, discard: false, keep: null }
    case 'finish':
      return { queue: state.queue.filter((h) => h !== action.hash), active: null, discard: false, keep: state.active === action.hash ? !state.discard : false }
  }
}

/** The unit to start now: the first one waiting, when the link allows it and none is running. */
export function startable(state: QueueState, link: LinkKind | null): string | null {
  if (state.active !== null || !canDownloadOn(link)) return null
  return state.queue.find((h) => h !== state.active) ?? null
}
