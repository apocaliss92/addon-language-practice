import { useMemo, useState } from 'react'
import { Text, View } from 'react-native'
import { EmptyState, Icon, KitScreenScroll, ScreenToolbar } from '@dominevo/viewer-kit'
import { Row } from '../kit.js'
import type { StoryHeader } from '../../shared/content-schema.js'
import { percentOf, storyGroups, type StoryEntry } from '../model/stories/coverage.js'
import { usePractice } from '../practice.js'
import { usePushedScreen } from '../pushed-screen.js'
import { ListGroup } from '../review/ListGroup.js'
import { useTheme } from '../theme.js'
import { useAppT } from '../use-t.js'
import { StoryReader } from './StoryReader.js'
import { useLoaded } from './use-loaded.js'

/** The numbers that begin with a vowel in Italian (otto, undici, ottanta to ottantanove) take another article. */
const knownKey = (n: number): string => (n === 8 || n === 11 || (n >= 80 && n < 90) ? 'stories.knownVowel' : 'stories.known')

/** Read or begun, said with a word and an icon; nothing on a new story. */
function StateMark({ state }: { readonly state: StoryEntry['state'] }): React.JSX.Element | null {
  const t = useAppT()
  const { colors, spacing, typography } = useTheme()
  if (state === 'new') return null
  const colour = state === 'read' ? colors.success : colors.primary
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
      <Icon name={state === 'read' ? 'check' : 'bookmark'} size={typography.size.lg} color={colour} />
      <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.md }}>{t(`stories.${state}`)}</Text>
    </View>
  )
}

export interface StoriesScreenProps {
  readonly onBack: () => void
}

/** The stories by level, the ones that suit the learner first. Every story can be opened. */
export function StoriesScreen({ onBack }: StoriesScreenProps): React.JSX.Element {
  const t = useAppT()
  const { colors, spacing, typography } = useTheme()
  const { stories, progress } = usePractice()
  const [open, setOpen] = useState<StoryHeader | null>(null)
  const { loaded, retry } = useLoaded(stories?.listed.index.hash ?? '', async () => (stories === null ? null : stories.index()))
  const index = loaded.state === 'ready' ? loaded.value : null
  const groups = useMemo(() => (index === null || progress === null ? [] : storyGroups(index.stories, progress)), [index, progress])
  usePushedScreen(open === null, onBack)

  if (open !== null) return <StoryReader header={open} onBack={() => setOpen(null)} />
  return (
    <View style={{ flex: 1 }}>
      <ScreenToolbar title={t('stories.title')} onBack={onBack} />
      {loaded.state === 'loading' || progress === null ? <EmptyState icon="book-open" title={t('common.loading')} /> : null}
      {loaded.state === 'failed' ? <EmptyState icon="book-open" title={t('stories.failed')} body={t('stories.failedBody')} action={{ label: t('common.retry'), onPress: retry }} /> : null}
      {loaded.state === 'ready' && progress !== null && groups.length === 0 ? <EmptyState icon="book-open" title={t('stories.none')} body={t('stories.noneBody')} /> : null}
      {groups.length === 0 ? null : (
        <KitScreenScroll contentContainerStyle={{ padding: spacing.xl, gap: spacing.xl }}>
          <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.lg, paddingHorizontal: spacing.md }}>{t('stories.intro')}</Text>
          {groups.map(({ level, entries }) => (
            <ListGroup key={level} title={level} testID={`stories-${level}`}>
              {entries.map(({ story, known, minutes, state }, i) => (
                <Row
                  key={story.id}
                  icon="book-open"
                  label={story.title}
                  description={`${t('stories.minutes', { n: minutes })} · ${t(knownKey(percentOf(known)), { n: percentOf(known) })}`}
                  right={<StateMark state={state} />}
                  last={i === entries.length - 1}
                  onPress={() => setOpen(story)}
                  testID={`story-${story.id}`}
                />
              ))}
            </ListGroup>
          ))}
        </KitScreenScroll>
      )}
    </View>
  )
}
