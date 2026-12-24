import { useCallback, useEffect, useRef } from 'react'
import { placeInStory } from '../../shared/story-progress.js'
import { usePractice } from '../practice.js'

/** How long the learner stays on a paragraph before it is saved: scrolling past writes nothing. */
const SETTLE_MS = 1500

export interface StoryPlaceKeeper {
  readonly reached: (paragraph: number) => void
  /** Forgets what waits to be saved: the chapter was finished, and its own save says where to go on. */
  readonly drop: () => void
}

/** Saves the paragraph reached in a chapter with the learner's progress, a moment after it settles and when the reader closes. */
export function useStoryPlace(storyId: string, chapter: string): StoryPlaceKeeper {
  const { update } = usePractice()
  const write = useRef(update)
  write.current = update
  const waiting = useRef<{ readonly paragraph: number; readonly timer: ReturnType<typeof setTimeout> } | null>(null)

  const save = useCallback((): void => {
    const now = waiting.current
    if (now === null) return
    clearTimeout(now.timer)
    waiting.current = null
    write.current((progress, at) => placeInStory(progress, storyId, { chapter, paragraph: now.paragraph }, at))
  }, [storyId, chapter])

  const reached = useCallback(
    (paragraph: number): void => {
      if (waiting.current?.paragraph === paragraph) return
      if (waiting.current !== null) clearTimeout(waiting.current.timer)
      waiting.current = { paragraph, timer: setTimeout(save, SETTLE_MS) }
    },
    [save],
  )

  const drop = useCallback((): void => {
    if (waiting.current !== null) clearTimeout(waiting.current.timer)
    waiting.current = null
  }, [])

  useEffect(() => save, [save])
  return { reached, drop }
}
