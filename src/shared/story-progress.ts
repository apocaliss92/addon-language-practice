/**
 * What is kept of the stories a learner reads: per story, the chapters read to the end and the place reached.
 * Two copies merge by the union of the chapters and the later place, so a story begun on one device goes on
 * where it was on another, and a chapter once read stays read. The answers to a story's questions are never kept.
 */
import { z } from 'zod'
import type { Progress } from './progress.js'

/** Stories kept at most, the latest opened first: far more than a course has. */
export const MAX_STORIES = 500
export const MAX_STORY_CHAPTERS = 30
const MAX_PARAGRAPH = 999

const ChapterId = z.string().min(1).max(100)

export const StoryRecordSchema = z.object({
  /** The chapters read to the end, sorted. */
  read: z.array(ChapterId).max(MAX_STORY_CHAPTERS),
  /** The chapter that is open, or was open last. */
  chapter: ChapterId,
  /** The paragraph of it at the top of the screen, from 0. */
  paragraph: z.number().int().min(0).max(MAX_PARAGRAPH),
  /** When the place was last moved: the later one wins a merge. */
  at: z.iso.datetime(),
})
export type StoryRecord = z.infer<typeof StoryRecordSchema>
export type StoryRecords = Readonly<Record<string, StoryRecord>>

export const StoriesProgressSchema = z.record(z.string().min(1).max(100), StoryRecordSchema).refine((s) => Object.keys(s).length <= MAX_STORIES, 'too many stories')

const byText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)
const place = (r: StoryRecord): string => JSON.stringify([r.at, r.chapter, r.paragraph])

export function mergeStory(a: StoryRecord, b: StoryRecord): StoryRecord {
  const later = byText(place(a), place(b)) >= 0 ? a : b
  return { ...later, read: [...new Set([...a.read, ...b.read])].toSorted(byText).slice(0, MAX_STORY_CHAPTERS) }
}

export function capStories(stories: StoryRecords): Record<string, StoryRecord> {
  const entries = Object.entries(stories)
  if (entries.length <= MAX_STORIES) return { ...stories }
  return Object.fromEntries(entries.toSorted(([a, x], [b, y]) => byText(y.at, x.at) || byText(a, b)).slice(0, MAX_STORIES))
}

export function mergeStories(a: StoryRecords, b: StoryRecords): Record<string, StoryRecord> {
  const out: Record<string, StoryRecord> = { ...a }
  for (const [id, record] of Object.entries(b)) {
    const have = out[id]
    out[id] = have === undefined ? record : mergeStory(have, record)
  }
  return capStories(out)
}

/** A place is never later than the hub's own clock: a phone set ahead must not hold it for ever. */
export function clampStories(stories: StoryRecords, now: Date): Record<string, StoryRecord> {
  const latest = now.toISOString()
  return Object.fromEntries(Object.entries(stories).map(([id, r]) => [id, r.at > latest ? { ...r, at: latest } : r]))
}

/** After the place already held, even when this device's clock is behind the one that wrote it. */
function movedAt(have: StoryRecord | undefined, now: Date): string {
  const earliest = have === undefined ? 0 : Date.parse(have.at) + 1
  return new Date(Math.max(now.getTime(), earliest)).toISOString()
}

export interface StoryPlace {
  readonly chapter: string
  readonly paragraph: number
}

/** The place reached. The same progress when nothing moved, so scrolling back and forth writes nothing. */
export function placeInStory(progress: Progress, storyId: string, { chapter, paragraph }: StoryPlace, now: Date): Progress {
  const have = progress.stories[storyId]
  if (have !== undefined && have.chapter === chapter && have.paragraph === paragraph) return progress
  const record: StoryRecord = { read: have?.read ?? [], chapter, paragraph: Math.min(Math.max(0, paragraph), MAX_PARAGRAPH), at: movedAt(have, now) }
  return { ...progress, stories: capStories({ ...progress.stories, [storyId]: record }), updatedAt: now.toISOString() }
}

/** A chapter read to the end, and the place that comes after it (the next chapter, or this one when it is the last). */
export function readStoryChapter(progress: Progress, storyId: string, chapter: string, next: string | null, now: Date): Progress {
  const have = progress.stories[storyId]
  const read = [...new Set([...(have?.read ?? []), chapter])].toSorted(byText).slice(0, MAX_STORY_CHAPTERS)
  const record: StoryRecord = { read, chapter: next ?? chapter, paragraph: 0, at: movedAt(have, now) }
  return { ...progress, stories: capStories({ ...progress.stories, [storyId]: record }), updatedAt: now.toISOString() }
}

export const isStoryRead = (record: StoryRecord | undefined, chapters: readonly string[]): boolean => record !== undefined && chapters.every((id) => record.read.includes(id))
