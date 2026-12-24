import { createElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SpeechEnd } from './voice-double.js'
import { fire, fireAction, render, type HostNode, type Screen } from '../../test-kit/render.js'
import { resetWorld, world } from '../../test-kit/world.js'
import { placeInStory, readStoryChapter } from '../../../shared/story-progress.js'
import { emitAppState } from '../../test-kit/react-native.js'
import { StoryReader } from '../StoryReader.js'
import { shelfOf, STORY } from './two-chapters.js'
import { resetVoice, voice } from './voice-double.js'

vi.mock('react', async (original) => (await import('../../test-kit/hooks.js')).reactWithTestHooks(original))
vi.mock('../../practice.js', async () => ({ usePractice: (await import('../../test-kit/world.js')).practiceOfWorld }))
vi.mock('../../voice.js', async () => ({ useVoice: (await import('./voice-double.js')).voiceOfSpec }))
vi.mock('../../today/use-day.js', () => ({ useDay: () => ({ day: '2030-03-10', zone: 'UTC' }) }))
vi.mock('../../voice/ListenButton.js', () => ({ ListenButton: 'ListenButton' }))

const onBack = vi.fn()
const HEADER = { id: STORY.id, title: STORY.title, level: STORY.level, chapters: STORY.chapters.map((c) => c.id), words: 20, vocabulary: [] }

async function open(): Promise<Screen> {
  const screen = render(createElement(StoryReader, { header: HEADER, onBack }))
  await screen.settle()
  return screen
}
const textOf = (node: HostNode): string => node.children.map((c) => (typeof c === 'string' ? c : textOf(c))).join('')
const heard = async (screen: Screen, end: SpeechEnd): Promise<void> => {
  voice.end(end)
  await screen.settle()
}
const optionOf = (screen: Screen, label: string): HostNode => {
  const found = screen.nodes().find((n) => n.props['onPress'] !== undefined && (n.props['label'] === label || n.props['accessibilityLabel'] === label || textOf(n) === label))
  if (found === undefined) throw new Error(`no option ${label}`)
  return found
}
const lay = (screen: Screen): void => {
  STORY.chapters[0]?.paragraphs.forEach((_, i) => fire(screen.get(`story-paragraph-${i}`), 'onLayout', { nativeEvent: { layout: { height: 400 } } }))
}
const scrollTo = (screen: Screen, y: number): void => fire(screen.get('story-scroll'), 'onScroll', { nativeEvent: { contentOffset: { x: 0, y } } })

describe('the story reader', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    resetWorld().stories = shelfOf(vi.fn())
    resetVoice()
    onBack.mockClear()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('shows the chapter in German, and the Italian of one paragraph only when it is asked for', async () => {
    const screen = await open()
    expect(screen.text()).toContain('Capitolo 1 di 2')
    expect(screen.text()).toContain('Der Hund schläft.')
    expect(screen.text()).not.toContain('Il cane dorme.')
    fire(screen.get('story-translate-0'), 'onPress')
    screen.flush()
    expect(screen.get('story-translation-0').children).toEqual(['Il cane dorme. La gatta è piccola.'])
    expect(screen.find('story-translation-1')).toBeNull()
    fire(screen.get('story-translate-0'), 'onPress')
    screen.flush()
    expect(screen.find('story-translation-0')).toBeNull()
  })

  it('lists the new words under the chapter with article, translation and plural', async () => {
    const screen = await open()
    expect(screen.find('story-word-garten')).not.toBeNull()
    expect(screen.text()).toContain('giardino')
    expect(screen.text()).toContain('Gärten')
  })

  it('reads sentence by sentence, marks the one being read, and stops at the end of the chapter', async () => {
    const screen = await open()
    expect(screen.find('story-reading')).toBeNull()
    fire(screen.get('story-play'), 'onPress')
    await screen.settle()
    expect(textOf(screen.get('story-reading'))).toContain('Der Hund schläft.')
    await heard(screen, 'done')
    expect(textOf(screen.get('story-reading'))).toContain('Die Katze ist klein.')
    await heard(screen, 'done')
    await heard(screen, 'done')
    expect(screen.find('story-reading')).toBeNull()
    expect(voice.said.map((u) => u.text)).toEqual(['Der Hund schläft.', 'Die Katze ist klein.', 'Der Garten ist groß.'])
  })

  it('goes on slower from the sentence being read, and after a stop from where it stopped', async () => {
    const screen = await open()
    fire(screen.get('story-play'), 'onPress')
    await screen.settle()
    await heard(screen, 'done')
    fire(screen.get('story-slow'), 'onPress')
    await screen.settle()
    expect(voice.said.map((u) => [u.text, u.slow])).toEqual([['Der Hund schläft.', false], ['Die Katze ist klein.', false], ['Die Katze ist klein.', true]])
    fire(screen.get('story-slow'), 'onPress')
    await screen.settle()
    expect(screen.find('story-reading')).toBeNull()
    expect(voice.said).toHaveLength(3)
    fire(screen.get('story-play'), 'onPress')
    await screen.settle()
    expect(voice.said.at(-1)).toMatchObject({ text: 'Die Katze ist klein.', slow: false })
  })

  it('says why it stopped when the phone cannot speak now, and is silent when another play took over', async () => {
    const screen = await open()
    fire(screen.get('story-play'), 'onPress')
    await screen.settle()
    await heard(screen, 'busy')
    expect(screen.find('story-problem')).not.toBeNull()
    fire(screen.get('story-play'), 'onPress')
    await screen.settle()
    await heard(screen, 'stopped')
    expect(screen.find('story-problem')).toBeNull()
    expect(screen.find('story-reading')).toBeNull()
  })

  it('offers no listening on a phone without a voice of the language', async () => {
    voice.speaks = false
    const screen = await open()
    expect(screen.find('story-play')).toBeNull()
    expect(screen.find('story-slow')).toBeNull()
    expect(screen.text()).toContain('Der Hund schläft.')
  })

  it('answers a question with the right option and why, and leaves the learner’s record alone', async () => {
    const screen = await open()
    const before = world.progress
    expect(screen.find('story-why-0')).toBeNull()
    fire(optionOf(screen, 'La gatta'), 'onPress')
    screen.flush()
    expect(screen.get('story-why-0')).toBeDefined()
    expect(screen.text()).toContain('La risposta giusta è: Il cane')
    expect(screen.text()).toContain('Lo dice la prima frase.')
    expect(world.progress).toBe(before)
  })

  it('keeps the chapter as read and opens the next without an answer, and goes back to the list after the last', async () => {
    const screen = await open()
    fire(screen.get('story-next'), 'onPress')
    await screen.settle()
    expect(world.progress.stories['der-hund']).toMatchObject({ read: ['der-hund-eins'], chapter: 'der-hund-zwei', paragraph: 0 })
    expect(screen.text()).toContain('Capitolo 2 di 2')
    expect(onBack).not.toHaveBeenCalled()
    fire(screen.get('story-next'), 'onPress')
    expect(world.progress.stories['der-hund']?.read).toEqual(['der-hund-eins', 'der-hund-zwei'])
    expect(onBack).toHaveBeenCalledTimes(1)
  })

  it('writes nothing for a story only opened, and the paragraph reached once the learner stays on it', async () => {
    const screen = await open()
    lay(screen)
    fire(screen.get('story-text'), 'onLayout', { nativeEvent: { layout: { y: 100 } } })
    scrollTo(screen, 0)
    vi.advanceTimersByTime(5000)
    expect(world.progress.stories).toEqual({})
    scrollTo(screen, 600)
    vi.advanceTimersByTime(1000)
    expect(world.progress.stories).toEqual({})
    vi.advanceTimersByTime(1000)
    expect(world.progress.stories['der-hund']).toMatchObject({ chapter: 'der-hund-eins', paragraph: 1 })
  })

  it('saves the paragraph reached when the reader closes, and a finished chapter is not overwritten by it', async () => {
    const left = await open()
    lay(left)
    fire(left.get('story-text'), 'onLayout', { nativeEvent: { layout: { y: 100 } } })
    scrollTo(left, 600)
    left.unmount()
    expect(world.progress.stories['der-hund']).toMatchObject({ chapter: 'der-hund-eins', paragraph: 1 })

    resetWorld().stories = shelfOf(vi.fn())
    const finished = await open()
    lay(finished)
    fire(finished.get('story-text'), 'onLayout', { nativeEvent: { layout: { y: 100 } } })
    scrollTo(finished, 600)
    fire(finished.get('story-next'), 'onPress')
    await finished.settle()
    vi.advanceTimersByTime(5000)
    finished.unmount()
    expect(world.progress.stories['der-hund']).toMatchObject({ chapter: 'der-hund-zwei', paragraph: 0 })
  })

  it('opens where the learner left it, also on another device, and lets the chapter before be read again', async () => {
    world.progress = placeInStory(world.progress, 'der-hund', { chapter: 'der-hund-zwei', paragraph: 1 }, new Date('2030-03-10T10:00:00Z'))
    const screen = await open()
    expect(screen.text()).toContain('Capitolo 2 di 2')
    fire(screen.get('story-previous'), 'onPress')
    await screen.settle()
    expect(screen.text()).toContain('Capitolo 1 di 2')
  })

  it('going back a chapter keeps that chapter as the place, at once, and what waited for the chapter left is forgotten', async () => {
    world.progress = readStoryChapter(world.progress, 'der-hund', 'der-hund-eins', 'der-hund-zwei', new Date('2030-03-10T10:00:00Z'))
    const screen = await open()
    lay(screen)
    fire(screen.get('story-text'), 'onLayout', { nativeEvent: { layout: { y: 100 } } })
    scrollTo(screen, 600)
    fire(screen.get('story-previous'), 'onPress')
    await screen.settle()
    expect(world.progress.stories['der-hund']).toMatchObject({ read: ['der-hund-eins'], chapter: 'der-hund-eins', paragraph: 0 })
    vi.advanceTimersByTime(5000)
    expect(world.progress.stories['der-hund']).toMatchObject({ chapter: 'der-hund-eins', paragraph: 0 })
    screen.unmount()
    expect(world.progress.stories['der-hund']).toMatchObject({ chapter: 'der-hund-eins', paragraph: 0 })
  })

  it('saves the paragraph reached at once when the app goes to the background', async () => {
    const screen = await open()
    lay(screen)
    fire(screen.get('story-text'), 'onLayout', { nativeEvent: { layout: { y: 100 } } })
    scrollTo(screen, 600)
    emitAppState('active')
    expect(world.progress.stories).toEqual({})
    emitAppState('background')
    expect(world.progress.stories['der-hund']).toMatchObject({ chapter: 'der-hund-eins', paragraph: 1 })
    screen.unmount()
    const before = world.progress
    emitAppState('background')
    expect(world.progress).toBe(before)
  })

  it('opened at a kept paragraph, a scroll event before the page moved there does not put the place back to the top', async () => {
    world.progress = placeInStory(world.progress, 'der-hund', { chapter: 'der-hund-eins', paragraph: 1 }, new Date('2030-03-10T10:00:00Z'))
    const screen = await open()
    // the list tells where it is before the paragraphs were measured: it is still at the top
    scrollTo(screen, 0)
    vi.advanceTimersByTime(5000)
    expect(world.progress.stories['der-hund']).toMatchObject({ chapter: 'der-hund-eins', paragraph: 1 })
    // measured, the page is at the kept paragraph; from now on a scroll is the learner's
    lay(screen)
    fire(screen.get('story-text'), 'onLayout', { nativeEvent: { layout: { y: 100 } } })
    scrollTo(screen, 0)
    vi.advanceTimersByTime(5000)
    expect(world.progress.stories['der-hund']).toMatchObject({ chapter: 'der-hund-eins', paragraph: 0 })
  })

  it('the scroll a reading aloud makes is not the learner reaching a paragraph', async () => {
    const screen = await open()
    lay(screen)
    fire(screen.get('story-text'), 'onLayout', { nativeEvent: { layout: { y: 100 } } })
    fire(screen.get('story-play'), 'onPress')
    await screen.settle()
    scrollTo(screen, 600)
    vi.advanceTimersByTime(5000)
    expect(world.progress.stories).toEqual({})
    // stopped, the same scroll is the learner's
    fire(screen.get('story-play'), 'onPress')
    await screen.settle()
    scrollTo(screen, 600)
    vi.advanceTimersByTime(5000)
    expect(world.progress.stories['der-hund']).toMatchObject({ chapter: 'der-hund-eins', paragraph: 1 })
  })

  it('names what the last button does, and writes the heading of the new words like the other headings', async () => {
    const screen = await open()
    expect(screen.get('story-next').props['label']).toBe('Vai al capitolo 2')
    const headings = screen.nodes().filter((n) => n.type === 'Text' && n.props['accessibilityRole'] === 'header')
    expect(headings.map(textOf)).toEqual(['Morgen', 'Parole nuove', 'Qualche domanda, se ti va'])
    expect(headings[1]?.props['style']).toEqual(headings[2]?.props['style'])
    fire(screen.get('story-next'), 'onPress')
    await screen.settle()
    expect(screen.get('story-next').props['label']).toBe('Concludi la storia')
  })

  it('stops the voice when it closes', async () => {
    const screen = await open()
    fire(screen.get('story-play'), 'onPress')
    await screen.settle()
    screen.unmount()
    expect(voice.stops).toBe(1)
  })

  it('says it cannot open a story that is neither on the phone nor reachable, and tries again', async () => {
    const story = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(STORY)
    world.stories = { ...shelfOf(vi.fn()), story }
    const screen = await open()
    expect(screen.text()).not.toContain('Der Hund schläft.')
    const failed = screen.ofType('EmptyState')[0]
    expect(failed?.props['title']).toBe('Non riesco ad aprire la storia')
    if (failed !== undefined) fireAction(failed)
    await screen.settle()
    expect(screen.text()).toContain('Der Hund schläft.')
  })
})
