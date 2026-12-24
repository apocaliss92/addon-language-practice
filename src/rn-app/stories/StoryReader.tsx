import { useState } from 'react'
import { View } from 'react-native'
import { EmptyState, ScreenToolbar } from '@dominevo/viewer-kit'
import type { Story, StoryChapter, StoryHeader } from '../../shared/content-schema.js'
import { practised } from '../../shared/progress.js'
import { placeInStory, readStoryChapter } from '../../shared/story-progress.js'
import { openingOf } from '../model/stories/reader.js'
import { usePractice } from '../practice.js'
import { usePushedScreen } from '../pushed-screen.js'
import { useDay } from '../today/use-day.js'
import { useAppT } from '../use-t.js'
import { StoryChapterView } from './StoryChapterView.js'
import { useLoaded } from './use-loaded.js'

/** The story open at a chapter: where the learner left it, on this device or on another. */
function OpenStory({ story, onBack }: { readonly story: Story; readonly onBack: () => void }): React.JSX.Element | null {
  const { progress, update } = usePractice()
  const { zone } = useDay()
  const [place, setPlace] = useState(() => openingOf(story, progress?.stories[story.id]))
  const chapter = story.chapters[place.chapter]
  if (chapter === undefined) return null
  const next = story.chapters[place.chapter + 1]
  const finish = (): void => {
    update((current, now) => practised(readStoryChapter(current, story.id, chapter.id, next?.id ?? null, now), now, zone))
    if (next === undefined) onBack()
    else setPlace({ chapter: place.chapter + 1, paragraph: 0 })
  }
  const before = story.chapters[place.chapter - 1]
  const previous = (earlier: StoryChapter): void => {
    update((current, now) => placeInStory(current, story.id, { chapter: earlier.id, paragraph: 0 }, now))
    setPlace({ chapter: place.chapter - 1, paragraph: 0 })
  }
  return (
    <StoryChapterView
      key={chapter.id}
      story={story}
      index={place.chapter}
      chapter={chapter}
      from={place.paragraph}
      onFinish={finish}
      onPrevious={before === undefined ? null : () => previous(before)}
      onBack={onBack}
    />
  )
}

/** One story, read from the phone or the hub. */
export function StoryReader({ header, onBack }: { readonly header: StoryHeader; readonly onBack: () => void }): React.JSX.Element {
  const t = useAppT()
  const { stories } = usePractice()
  const { loaded, retry } = useLoaded(header.id, async () => (stories === null ? null : stories.story(header.id)))
  usePushedScreen(true, onBack)
  if (loaded.state === 'ready' && loaded.value !== null) return <OpenStory story={loaded.value} onBack={onBack} />
  return (
    <View style={{ flex: 1 }}>
      <ScreenToolbar title={header.title} onBack={onBack} />
      {loaded.state === 'loading' ? <EmptyState icon="book-open" title={t('common.loading')} /> : <EmptyState icon="book-open" title={t('stories.failedOne')} body={t('stories.failedBody')} action={{ label: t('common.retry'), onPress: retry }} />}
    </View>
  )
}
