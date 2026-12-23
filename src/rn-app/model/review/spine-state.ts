/** What the hub answered about the grammar points of one pair. */
export type SpineAnswer =
  | { readonly pair: string; readonly kind: 'ready'; readonly byTag: ReadonlyMap<string, string> }
  | { readonly pair: string; readonly kind: 'failed' }

export interface SpineView {
  readonly labels: ReadonlyMap<string, string>
  /** The pair has a spine and the hub could not give it: say so, offer Retry. */
  readonly failed: boolean
}

const NONE: SpineView = { labels: new Map(), failed: false }

/** The view for `pair`: an answer about another pair (a switch in flight, a late answer) is never shown. */
export function spineViewOf(answer: SpineAnswer | null, pair: string | null): SpineView {
  if (answer === null || pair === null || answer.pair !== pair) return NONE
  return answer.kind === 'ready' ? { labels: answer.byTag, failed: false } : { labels: NONE.labels, failed: true }
}

