import { createElement, useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { sampleStory } from '../../content-build/__tests__/sample-story.js'
import type { Catalog, CatalogLevel, CatalogStories } from '../../shared/content-schema.js'
import { ContentCache } from '../model/content-cache.js'
import type { UnitRef } from '../model/downloads.js'
import type { FileStore } from '../model/file-store.js'
import type { StoryFetchers } from '../model/stories/fetch.js'
import { render, type Screen } from '../test-kit/render.js'
import type { Downloads } from '../use-downloads.js'
import { useStoryShelf } from '../use-story-shelf.js'

vi.mock('react', async (original) => (await import('../test-kit/hooks.js')).reactWithTestHooks(original))

const UNIT_HASH = 'aaaaaaaaaaaaaaaa'
const OTHER_HASH = 'bbbbbbbbbbbbbbbb'
const story = sampleStory()
const level: CatalogLevel = {
  pair: 'it-de', from: 'it', to: 'de', level: 'A1', title: 'A1', version: '1.0.0', index: { bytes: 1, hash: '0000000000000001' },
  units: [
    { id: story.after, bytes: 1, hash: UNIT_HASH, lessons: 1, exercises: 1, items: 1 },
    { id: 'another-unit', bytes: 1, hash: OTHER_HASH, lessons: 1, exercises: 1, items: 1 },
  ],
  idioms: null,
}
const listed: CatalogStories = { pair: 'it-de', index: { bytes: 1, hash: 'dddddddddddddddd' }, files: [{ id: story.id, after: story.after, level: story.level, bytes: 1, hash: 'cccccccccccccccc' }] }
const catalog: Catalog = { schemaVersion: 2, generatedAt: '2026-01-01T00:00:00Z', levels: [level], placements: [], grammars: [], stories: [listed] }
const refs: readonly UnitRef[] = level.units.map((unit) => ({ entry: level, id: unit.id, hash: unit.hash, bytes: unit.bytes, title: unit.id }))

function memoryStore(): FileStore & { readonly files: Map<string, string> } {
  const files = new Map<string, string>()
  return {
    files,
    has: async (name) => files.has(name),
    read: async (name) => files.get(name) ?? null,
    write: async (name, text) => void files.set(name, text),
    remove: async (name) => void files.delete(name),
    list: async () => [...files.keys()],
  }
}

const downloadsOf = (kept: readonly string[]): Downloads => ({
  kept: new Set(kept),
  active: null,
  queue: [],
  link: 'wifi',
  failure: null,
  stateOf: () => 'not-on-phone',
  download: () => undefined,
  cancel: () => undefined,
  remove: () => undefined,
  keep: () => undefined,
})

interface Phone {
  readonly screen: Screen
  readonly asked: string[]
  readonly files: () => readonly string[]
  /** The units on the phone change, the way a download or a removal changes them. */
  readonly keep: (kept: readonly string[]) => Promise<void>
}

async function phone(kept: readonly string[]): Promise<Phone> {
  const store = memoryStore()
  const cache = new ContentCache(store)
  const asked: string[] = []
  const online: StoryFetchers = {
    storyIndex: async () => (asked.push('index'), { schemaVersion: 2, pair: 'it-de', stories: [] }),
    story: async () => (asked.push('story'), story),
  }
  const hold: { set: ((next: Downloads) => void) | null } = { set: null }
  function Probe(): null {
    const [downloads, setDownloads] = useState(() => downloadsOf(kept))
    hold.set = setDownloads
    useStoryShelf(online, cache, catalog, 'it-de', refs, downloads)
    return null
  }
  const screen = render(createElement(Probe))
  await screen.settle()
  return {
    screen,
    asked,
    files: () => [...store.files.keys()].filter((name) => name.startsWith('stor')).sort(),
    keep: async (next) => {
      hold.set?.(downloadsOf(next))
      await screen.settle()
    },
  }
}

describe('the stories of the units on the phone', () => {
  it('brings nothing while the unit of a story is not on the phone', async () => {
    const { asked, files } = await phone([OTHER_HASH])
    expect(asked).toEqual([])
    expect(files()).toEqual([])
  })

  it('brings the list and the story when their unit lands, and takes the story away with the unit', async () => {
    const { asked, files, keep } = await phone([])
    await keep([UNIT_HASH])
    expect(asked).toEqual(['index', 'story'])
    expect(files()).toEqual(['stories-dddddddddddddddd.json', 'story-cccccccccccccccc.json'])
    // another unit comes and goes: the story stays, and is not asked for again
    await keep([UNIT_HASH, OTHER_HASH])
    await keep([UNIT_HASH])
    expect(asked).toEqual(['index', 'story'])
    expect(files()).toEqual(['stories-dddddddddddddddd.json', 'story-cccccccccccccccc.json'])
    await keep([])
    expect(files()).toEqual(['stories-dddddddddddddddd.json'])
  })
})
