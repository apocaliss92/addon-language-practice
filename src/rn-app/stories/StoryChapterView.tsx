import { useCallback, useMemo, useRef, useState } from 'react'
import { ScrollView, Text, View, type ScrollEvent, type ScrollViewHandle } from 'react-native'
import { kitScrollBottomPadding, ScreenToolbar, useKitBottomInset } from '@dominevo/viewer-kit'
import type { Story, StoryChapter } from '../../shared/content-schema.js'
import { Button } from '../kit.js'
import { firstOf, paragraphAt, sentencesOf, topsOf } from '../model/stories/reader.js'
import { useTheme } from '../theme.js'
import { useAppT } from '../use-t.js'
import { useVoice } from '../voice.js'
import { StoryListenBar } from './StoryListenBar.js'
import { StoryParagraph } from './StoryParagraph.js'
import { StoryQuestions } from './StoryQuestions.js'
import { StoryWords } from './StoryWords.js'
import { useReadAloud } from './use-read-aloud.js'
import { useStoryPlace } from './use-story-place.js'

/** The widest a line of the story gets: beyond it the eye loses the next line. */
const READING_WIDTH = 680
const SCROLL_EVERY_MS = 100

export interface StoryChapterViewProps {
  readonly story: Story
  readonly index: number
  readonly chapter: StoryChapter
  /** The paragraph the learner had reached. */
  readonly from: number
  readonly onFinish: () => void
  /** Opens the chapter before this one, and saves it as the place. */
  readonly onPrevious: (() => void) | null
  readonly onBack: () => void
}

/** One chapter: the text to read and to hear, its new words, a few questions to skip or answer, and the way on. */
export function StoryChapterView({ story, index, chapter, from, onFinish, onPrevious, onBack }: StoryChapterViewProps): React.JSX.Element {
  const t = useAppT()
  const { colors, spacing, typography } = useTheme()
  const { caps } = useVoice()
  const gap = spacing.xl
  const bottom = useKitBottomInset?.() ?? 0
  const scroll = useRef<ScrollViewHandle | null>(null)
  const heights = useRef<ReadonlyMap<number, number>>(new Map())
  const textTop = useRef<number | null>(null)
  const restored = useRef(from === 0)
  const inView = useRef(from)
  const [stopped, setStopped] = useState<{ readonly at: number; readonly view: number } | null>(null)
  const sentences = useMemo(() => sentencesOf(chapter), [chapter])
  const { reached, drop } = useStoryPlace(story.id, chapter.id)

  const goTo = useCallback((paragraph: number, animated: boolean): boolean => {
    const top = topsOf(heights.current, gap).get(paragraph)
    if (top === undefined || textTop.current === null) return false
    scroll.current?.scrollTo({ y: textTop.current + top, animated })
    return true
  }, [gap])
  const arrive = useCallback(
    (paragraph: number): void => {
      if (paragraph === inView.current) return
      inView.current = paragraph
      reached(paragraph)
    },
    [reached],
  )
  const onSentence = useCallback(
    (at: number): void => {
      const paragraph = sentences[at]?.paragraph ?? 0
      if (paragraph !== inView.current) goTo(paragraph, true)
      arrive(paragraph)
    },
    [sentences, goTo, arrive],
  )
  const { reading, problem, start, stop } = useReadAloud(sentences, onSentence)
  const playing = reading === null ? null : sentences[reading.at]

  const restore = (): void => {
    if (!restored.current) restored.current = goTo(from, false)
  }
  const onScroll = (e: ScrollEvent): void => {
    // The scroll a play makes by itself says nothing about where the learner is.
    if (restored.current && reading === null) arrive(Math.min(chapter.paragraphs.length - 1, paragraphAt(topsOf(heights.current, gap), e.nativeEvent.contentOffset.y - (textTop.current ?? 0) + gap)))
  }
  const press = (slow: boolean): void => {
    if (reading !== null && reading.slow === slow) {
      setStopped({ at: reading.at, view: inView.current })
      stop()
      return
    }
    // Stopped here a moment ago: go on from that sentence. Moved since: from the paragraph on screen.
    const resume = stopped !== null && stopped.view === inView.current ? stopped.at : firstOf(sentences, inView.current)
    setStopped(null)
    start(reading?.at ?? resume, slow)
  }
  // Leaving by a button: the voice stops, and the place is the one the button saves, not the paragraph left behind.
  const leave = (then: () => void): void => {
    stop()
    drop()
    then()
  }

  const last = index === story.chapters.length - 1
  const base = spacing['3xl']
  return (
    <View style={{ flex: 1 }}>
      <ScreenToolbar title={story.title} subtitle={t('stories.chapter', { n: index + 1, total: story.chapters.length })} onBack={onBack} />
      {caps.speak ? <StoryListenBar playing={reading === null ? null : reading.slow ? 'slow' : 'normal'} problem={problem} width={READING_WIDTH} onPress={press} /> : null}
      <ScrollView ref={scroll} onScroll={onScroll} scrollEventThrottle={SCROLL_EVERY_MS} contentContainerStyle={{ padding: spacing.xl, paddingBottom: kitScrollBottomPadding?.(base, bottom) ?? base }} testID="story-scroll">
        <View style={{ width: '100%', maxWidth: READING_WIDTH, alignSelf: 'center', gap: spacing['3xl'] }}>
          <View style={{ gap: spacing.sm }}>
            <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: typography.size.xxl, fontWeight: typography.weight.bold }}>{chapter.title}</Text>
            <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.lg }}>{chapter.titleTranslation}</Text>
          </View>
          <View
            testID="story-text"
            style={{ gap }}
            onLayout={(e) => {
              textTop.current = e.nativeEvent.layout.y
              restore()
            }}
          >
            {chapter.paragraphs.map((paragraph, i) => (
              <StoryParagraph
                key={i}
                index={i}
                paragraph={paragraph}
                reading={playing?.paragraph === i ? playing.sentence : null}
                onHeight={(height) => {
                  heights.current = new Map([...heights.current, [i, height]])
                  restore()
                }}
              />
            ))}
          </View>
          <StoryWords pair={story.pair} words={chapter.words} />
          <StoryQuestions questions={chapter.questions} />
          <View style={{ gap: spacing.lg }}>
            <Button label={last ? t('stories.finish') : t('stories.next', { n: index + 2 })} size="lg" onPress={() => leave(onFinish)} testID="story-next" />
            {onPrevious === null ? null : <Button label={t('stories.previous', { n: index })} kind="secondary" size="lg" onPress={() => leave(onPrevious)} testID="story-previous" />}
          </View>
        </View>
      </ScrollView>
    </View>
  )
}
