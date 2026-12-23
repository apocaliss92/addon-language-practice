/** The app's sections in the order of the bar. The idioms are inside the dictionary: the kit's bar holds four sections. Settings is the fifth entry; the kit appends it, so it is not one of these. */
export const SECTION_ORDER = ['lessons', 'today', 'review', 'dictionary'] as const
export type SectionId = (typeof SECTION_ORDER)[number]

/** Which of the optional sections have something to show. Lessons and the review always do. */
export interface SectionAvailability {
  readonly today: boolean
  readonly dictionary: boolean
}

/** The sections to draw: a section whose screen does not exist yet is left out rather than drawn empty. */
export function shownSections(available: SectionAvailability): readonly SectionId[] {
  return SECTION_ORDER.filter((id) => id === 'lessons' || id === 'review' || available[id])
}
