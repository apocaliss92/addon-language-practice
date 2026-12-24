/** How much of a story a learner can read with the words already met, and which stories suit them. Pure. */
import { levelIndex, type Level, type StoryHeader } from '../../../shared/content-schema.js'
import { recogniseCard } from '../../../shared/id-maps.js'
import type { Progress } from '../../../shared/progress.js'
import { isStoryRead, type StoryRecord } from '../../../shared/story-progress.js'

/** From this share of known words a story reads without stopping. */
export const COMFORTABLE = 0.9

/** The share of the running words the learner has met: the word is in review, or the lesson that brings it is done, or its level lies below the learner's. */
export function knownShare(story: StoryHeader, progress: Progress): number {
  const from = progress.level === null ? -1 : levelIndex(progress.level)
  let known = 0
  for (const { level, lessons } of story.vocabulary) {
    for (const [lesson, [plain, items]] of Object.entries(lessons)) {
      const met = levelIndex(level) < from || progress.completed[lesson]?.finished === true
      if (met) known += plain
      for (const [ids, n] of Object.entries(items)) if (met || ids.split(' ').some((id) => progress.cards[recogniseCard(id)] !== undefined)) known += n
    }
  }
  return story.words === 0 ? 0 : Math.min(1, known / story.words)
}

/** Whole percent, never rounded up to a 100 that is not one. */
export const percentOf = (share: number): number => Math.floor(share * 100)

/** Reading pace of a learner, in words a minute. */
const PACE: Readonly<Record<Level, number>> = { A1: 60, A2: 75, B1: 90, B2: 110, C1: 130, C2: 150 }
export const minutesOf = (story: Pick<StoryHeader, 'words' | 'level'>): number => Math.max(1, Math.round(story.words / PACE[story.level]))

export type StoryState = 'new' | 'started' | 'read'

export interface StoryEntry {
  readonly story: StoryHeader
  readonly known: number
  readonly minutes: number
  readonly state: StoryState
}

export interface StoryGroup {
  readonly level: Level
  readonly entries: readonly StoryEntry[]
}

function stateOf(record: StoryRecord | undefined, story: StoryHeader): StoryState {
  if (record === undefined) return 'new'
  return isStoryRead(record, story.chapters) ? 'read' : 'started'
}

/** Begun first, then what reads comfortably, then what is still hard, then what was read. */
const rankOf = (e: StoryEntry): number => (e.state === 'read' ? 3 : e.state === 'started' ? 0 : e.known >= COMFORTABLE ? 1 : 2)

/**
 * The list by level. A level whose best story suits the learner stands first; among those the higher level,
 * since what lies far below is easy but dull. In a level the stories that suit come first, then the order
 * of the course. No story is left out and none is locked.
 */
export function storyGroups(stories: readonly StoryHeader[], progress: Progress): readonly StoryGroup[] {
  const entries = stories.map((story): StoryEntry => ({ story, known: knownShare(story, progress), minutes: minutesOf(story), state: stateOf(progress.stories[story.id], story) }))
  const levels = [...new Set(stories.map((s) => s.level))]
  const best = (level: Level): number => Math.min(...entries.filter((e) => e.story.level === level).map(rankOf))
  return levels
    .toSorted((a, b) => best(a) - best(b) || (best(a) <= 1 ? levelIndex(b) - levelIndex(a) : levelIndex(a) - levelIndex(b)))
    .map((level) => ({ level, entries: entries.filter((e) => e.story.level === level).toSorted((a, b) => rankOf(a) - rankOf(b)) }))
}
