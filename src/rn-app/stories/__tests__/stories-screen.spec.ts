import { createElement } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { StoryHeader } from '../../../shared/content-schema.js'
import { fire, render, type Screen } from '../../test-kit/render.js'
import { resetWorld, world } from '../../test-kit/world.js'
import { readStoryChapter } from '../../../shared/story-progress.js'
import { ReviewScreen } from '../../review/ReviewScreen.js'
import { StoriesScreen } from '../StoriesScreen.js'
import { shelfOf } from './two-chapters.js'
import { resetVoice } from './voice-double.js'

vi.mock('react', async (original) => (await import('../../test-kit/hooks.js')).reactWithTestHooks(original))
vi.mock('../../practice.js', async () => ({ usePractice: (await import('../../test-kit/world.js')).practiceOfWorld }))
vi.mock('../../voice.js', async () => ({ useVoice: (await import('./voice-double.js')).voiceOfSpec }))
vi.mock('../../today/use-day.js', () => ({ useDay: () => ({ day: '2030-03-10', zone: 'UTC' }) }))
vi.mock('../../CourseGate.js', () => ({ CourseGate: ({ children }: { readonly children: () => unknown }) => children() }))
// The day after the first: on the first day the review is only the way to the first lesson.
vi.mock('../../today/use-today.js', async (original) => {
  const { useToday } = await original<typeof import('../../today/use-today.js')>()
  return { useToday: () => ({ ...useToday(), firstDay: false }) }
})
vi.mock('../../review/use-idiom-decks.js', async () => ({ useIdiomDecks: (await import('../../test-kit/world.js')).decksOfWorld }))
vi.mock('../../voice/ListenButton.js', () => ({ ListenButton: 'ListenButton' }))

const header = (id: string, over: Partial<StoryHeader> = {}): StoryHeader => ({ id, title: id, level: 'A1', chapters: [`${id}-eins`], words: 400, vocabulary: [], ...over })
const HEADERS = [header('der-hund'), header('die-reise', { level: 'A2' })]
const index = (stories: readonly StoryHeader[]) => vi.fn(async () => ({ schemaVersion: 2 as const, pair: 'it-de', stories: [...stories] }))

async function open(): Promise<Screen> {
  const screen = render(createElement(StoriesScreen, { onBack: vi.fn() }))
  await screen.settle()
  return screen
}

describe('the list of the stories', () => {
  beforeEach(() => {
    resetWorld().stories = shelfOf(index(HEADERS))
    resetVoice()
  })

  it('lists every story under its level, with its minutes and the share of known words, and all of them open', async () => {
    const screen = await open()
    expect(screen.find('stories-A1')).not.toBeNull()
    expect(screen.find('stories-A2')).not.toBeNull()
    const row = screen.get('story-die-reise')
    expect(row.props['description']).toMatch(/^\d+ min · Conosci (il |lo |l')\d+% delle parole$/)
    expect(row.props['onPress']).toBeTypeOf('function')
    fire(screen.get('story-der-hund'), 'onPress')
    await screen.settle()
    expect(screen.text()).toContain('Der Hund schläft.')
  })

  it('says what the stories are without a number of chapters the content does not promise', async () => {
    expect((await open()).text()).not.toMatch(/tre capitoli|three chapters/)
  })

  it('writes «lo 0%» and «l\'1%»', async () => {
    const known = async (n: number): Promise<unknown> => {
      world.stories = shelfOf(index([header('der-hund', { words: 100, vocabulary: n === 0 ? [] : [{ level: 'A1', lessons: { 'tiere-1': [n, {}] } }] })]))
      world.progress = { ...world.progress, level: 'A2' }
      return (await open()).get('story-der-hund').props['description']
    }
    expect(await known(0)).toContain('Conosci lo 0% delle parole')
    expect(await known(1)).toContain("Conosci l'1% delle parole")
    expect(await known(50)).toContain('Conosci il 50% delle parole')
  })

  it('writes the Italian article the number asks for', async () => {
    world.stories = shelfOf(index([header('der-hund', { words: 100, vocabulary: [{ level: 'A1', lessons: { 'tiere-1': [87, {}] } }] })]))
    world.progress = { ...world.progress, level: 'A2' }
    expect((await open()).get('story-der-hund').props['description']).toContain("Conosci l'87% delle parole")
  })

  it('marks a story that was read', async () => {
    expect((await open()).text()).not.toContain('Letta')
    world.progress = readStoryChapter(world.progress, 'der-hund', 'der-hund-eins', null, new Date('2030-03-10T10:00:00Z'))
    expect((await open()).text()).toContain('Letta')
  })

  it('tells a list that cannot be read from a course with no stories', async () => {
    world.stories = shelfOf(vi.fn(async () => Promise.reject(new Error('offline'))))
    expect((await open()).ofType('EmptyState').map((n) => n.props['title'])).toEqual(['Non riesco ad aprire le storie'])
    world.stories = shelfOf(index([]))
    expect((await open()).ofType('EmptyState').map((n) => n.props['title'])).toEqual(['Nessuna storia per questo corso'])
  })
})

describe('the way in from the review', () => {
  const home = async (): Promise<Screen> => {
    const screen = render(createElement(ReviewScreen))
    await screen.settle()
    return screen
  }

  it('is a row of the review, only where the pair has stories, and leads there and back', async () => {
    resetWorld()
    expect((await home()).find('train-stories')).toBeNull()
    world.stories = shelfOf(index(HEADERS))
    const screen = await home()
    fire(screen.get('train-stories'), 'onPress')
    await screen.settle()
    expect(screen.find('story-der-hund')).not.toBeNull()
    fire(screen.ofType('ScreenToolbar')[0] ?? screen.get('toolbar'), 'onBack')
    await screen.settle()
    expect(screen.find('train-stories')).not.toBeNull()
  })
})
