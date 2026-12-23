import type { Case, LessonItem } from '../../shared/content-schema.js'

/** What a word governs, for the card line: the case, and the preposition that takes it (null when there is none). */
export interface GovernsView {
  readonly case: Case
  readonly preposition: string | null
}

export function governsOf(item: LessonItem): GovernsView | null {
  if (item.governs === undefined) return null
  return { case: item.governs.case, preposition: item.governs.preposition ?? null }
}
