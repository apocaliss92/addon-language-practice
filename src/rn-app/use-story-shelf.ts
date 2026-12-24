import { useEffect, useMemo, useRef } from 'react'
import { logger } from '@dominevo/viewer-kit'
import type { Catalog, CatalogStories, CatalogStory, Story, StoryIndex } from '../shared/content-schema.js'
import type { ContentCache } from './model/content-cache.js'
import type { UnitRef } from './model/downloads.js'
import { StoryShelf, type StoryFetchers } from './model/stories/fetch.js'
import type { Downloads } from './use-downloads.js'

export interface PairStories {
  /** What the catalog lists: the list and every story, by hash. */
  readonly listed: CatalogStories
  readonly index: () => Promise<StoryIndex>
  /** Null when the catalog does not list the story. */
  readonly story: (id: string) => Promise<Story | null>
}

/** The stories placed after the units that are on the phone. */
export const storiesOfUnits = (listed: CatalogStories, refs: readonly UnitRef[], kept: ReadonlySet<string>): readonly CatalogStory[] => {
  const units = new Set(refs.filter((r) => kept.has(r.hash)).map((r) => r.id))
  return listed.files.filter((f) => units.has(f.after))
}

/**
 * The stories of the active pair. A unit on the phone has its stories there too: they are brought when the
 * unit lands (with the list, so they open with no network) and taken away when the unit is.
 */
export function useStoryShelf(online: StoryFetchers, cache: ContentCache | null, catalog: Catalog | null, pair: string | null, refs: readonly UnitRef[], downloads: Downloads | null): PairStories | null {
  const shelf = useMemo(() => new StoryShelf(online, cache), [online, cache])
  const listed = useMemo(() => catalog?.stories.find((s) => s.pair === pair) ?? null, [catalog, pair])
  const kept = downloads?.kept ?? null
  const held = useRef<readonly CatalogStory[]>([])

  useEffect(() => {
    if (cache === null || listed === null || kept === null) return
    const wanted = storiesOfUnits(listed, refs, kept)
    const removed = held.current.filter((h) => listed.files.some((f) => f.hash === h.hash) && !wanted.some((w) => w.hash === h.hash))
    held.current = wanted
    for (const file of removed) void shelf.forget(file)
    if (wanted.length === 0) return
    const bring = async (): Promise<void> => {
      await shelf.index(listed)
      for (const file of wanted) await shelf.bring(listed.pair, file)
    }
    bring().catch((error: unknown) => logger.warn('language-practice', 'could not bring the stories of a unit', { error: error instanceof Error ? error.message : String(error) }))
  }, [cache, listed, kept, refs, shelf])

  return useMemo(
    () =>
      listed === null
        ? null
        : {
            listed,
            index: () => shelf.index(listed),
            story: async (id) => {
              const file = listed.files.find((f) => f.id === id)
              return file === undefined ? null : shelf.story(listed.pair, file)
            },
          },
    [listed, shelf],
  )
}
