/** The reader's own bookkeeping: where a chapter opens, which sentence comes next, what the screen shows. Pure. */
import type { Story, StoryChapter } from '../../../shared/content-schema.js'
import type { StoryRecord } from '../../../shared/story-progress.js'

/** A sentence by its place in the chapter. */
export interface SentenceAt {
  readonly paragraph: number
  readonly sentence: number
  readonly text: string
}

export const sentencesOf = (chapter: StoryChapter): readonly SentenceAt[] => chapter.paragraphs.flatMap((sentences, paragraph) => sentences.map(({ text }, sentence) => ({ paragraph, sentence, text })))

/** The first sentence of a paragraph: reading aloud begins where the learner is, not at the top. */
export function firstOf(sentences: readonly SentenceAt[], paragraph: number): number {
  const at = sentences.findIndex((s) => s.paragraph >= paragraph)
  return at === -1 ? 0 : at
}

/** Where a story opens: the place kept, or its beginning; a chapter this content no longer has is the first one not read. */
export function openingOf(story: Story, record: StoryRecord | undefined): { readonly chapter: number; readonly paragraph: number } {
  if (record === undefined) return { chapter: 0, paragraph: 0 }
  const kept = story.chapters.findIndex((c) => c.id === record.chapter)
  if (story.chapters.every((c) => record.read.includes(c.id))) return { chapter: 0, paragraph: 0 }
  if (kept === -1) return { chapter: Math.max(0, story.chapters.findIndex((c) => !record.read.includes(c.id))), paragraph: 0 }
  return { chapter: kept, paragraph: Math.min(record.paragraph, (story.chapters[kept]?.paragraphs.length ?? 1) - 1) }
}

/**
 * Where each paragraph begins, from the heights measured so far and the gap between two. Heights, not
 * positions: a browser tells a paragraph that it grew (its translation opened), never that it moved.
 * It stops at the first paragraph with no height yet.
 */
export function topsOf(heights: ReadonlyMap<number, number>, gap: number): ReadonlyMap<number, number> {
  const tops = new Map([[0, 0]])
  let top = 0
  for (let i = 0; ; i += 1) {
    const height = heights.get(i)
    if (height === undefined) return tops
    top += height + gap
    tops.set(i + 1, top)
  }
}

/** The paragraph at the top of the screen, from the tops of the paragraphs and how far the page has moved. */
export function paragraphAt(tops: ReadonlyMap<number, number>, y: number): number {
  const passed = [...tops].filter(([, top]) => top <= y).map(([index]) => index)
  return passed.length === 0 ? 0 : Math.max(...passed)
}
