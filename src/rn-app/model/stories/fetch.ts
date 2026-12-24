/**
 * The stories of a pair, asked of the hub with the phone's copy behind them. The list is small and kept when
 * it is read; a story once opened, or brought with its unit, is read from the phone with no request.
 */
import { StoryIndexSchema, StorySchema, contentOrThrow, readContent, type CatalogStories, type CatalogStory, type Story, type StoryIndex } from '../../../shared/content-schema.js'
import { parsed, type ContentCache } from '../content-cache.js'
import { HashCache } from '../level-loader.js'

export interface StoryFetchers {
  storyIndex(pair: string): Promise<StoryIndex>
  story(pair: string, id: string): Promise<Story>
}

export const readStoryIndex = (raw: unknown): StoryIndex => contentOrThrow(readContent(StoryIndexSchema, raw))
export const readStory = (raw: unknown): Story => contentOrThrow(readContent(StorySchema, raw))

/** The stories read so far, each by the hash the catalog lists: a changed file is asked for again. */
export class StoryShelf {
  private readonly indexes = new HashCache<StoryIndex>()
  private readonly stories = new HashCache<Story>()

  constructor(
    private readonly online: StoryFetchers,
    private readonly cache: ContentCache | null,
  ) {}

  index(listed: CatalogStories): Promise<StoryIndex> {
    return this.indexes.through(listed.index.hash, () => this.kept('stories', listed.index.hash, readStoryIndex, () => this.online.storyIndex(listed.pair)))
  }

  story(pair: string, file: CatalogStory): Promise<Story> {
    return this.stories.through(file.hash, () => this.kept('story', file.hash, readStory, () => this.online.story(pair, file.id)))
  }

  /** Makes sure the story is on the phone, also when it is only held in memory. */
  async bring(pair: string, file: CatalogStory): Promise<void> {
    const story = await this.story(pair, file)
    if (this.cache !== null && (await this.cache.read('story', file.hash)) === null) await this.cache.write('story', file.hash, JSON.stringify(story))
  }

  /** Takes a story off the phone, with the unit it came with. */
  async forget(file: CatalogStory): Promise<void> {
    await this.cache?.remove('story', file.hash)
  }

  private async kept<T>(kind: 'stories' | 'story', hash: string, read: (raw: unknown) => T, ask: () => Promise<T>): Promise<T> {
    if (this.cache === null) return ask()
    const copy = parsed(await this.cache.read(kind, hash), read)
    if (copy !== null) return copy
    const value = await ask()
    await this.cache.write(kind, hash, JSON.stringify(value))
    return value
  }
}
