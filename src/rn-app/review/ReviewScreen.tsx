import { useState } from 'react'
import { Text, View } from 'react-native'
import { EmptyState, Icon, ScreenToolbar } from '@dominevo/viewer-kit'
import { Button } from '../kit.js'
import { useTheme } from '../theme.js'
import { CourseGate } from '../CourseGate.js'
import { LearnSection } from '../LearnSection.js'
import type { Turn } from '../model/today/run.js'
import { useToday, type TodayData } from '../today/use-today.js'
import { useAppT } from '../use-t.js'
import { StoriesScreen } from '../stories/StoriesScreen.js'
import { ErrorsScreen } from './ErrorsScreen.js'
import { FreeSession } from './FreeSession.js'
import { IdiomsScreen } from './IdiomsScreen.js'
import { ReviewHome } from './ReviewHome.js'
import { WordsScreen } from './WordsScreen.js'

type Where =
  | { readonly kind: 'home' }
  | { readonly kind: 'words' }
  | { readonly kind: 'errors' }
  | { readonly kind: 'idioms' }
  | { readonly kind: 'stories' }
  | { readonly kind: 'lesson' }
  | { readonly kind: 'session'; readonly title: string; readonly turns: readonly Turn[] }

/** Nothing learned yet: what Review will hold, and the way to the first lesson. */
function EmptyReview({ onStart }: { readonly onStart: (() => void) | null }): React.JSX.Element {
  const t = useAppT()
  const { colors, spacing, typography } = useTheme()
  return (
    <View style={{ flex: 1 }}>
      <ScreenToolbar title={t('review.title')} />
      <View style={{ padding: spacing.xl, gap: spacing.xl }}>
        <View style={{ alignItems: 'center', gap: spacing.md, paddingTop: spacing['3xl'] }}>
          <Icon name="repeat" size={typography.size.xxl} color={colors.primary} />
          <Text style={{ color: colors.foreground, fontSize: typography.size.xl, fontWeight: typography.weight.bold, textAlign: 'center' }}>{t('train.emptyTitle')}</Text>
          <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.lg, textAlign: 'center' }}>{t('train.emptyBody')}</Text>
        </View>
        {onStart === null ? null : <Button label={t('train.emptyAction')} size="lg" onPress={onStart} testID="train-first" />}
      </View>
    </View>
  )
}

function ReviewLoaded({ today }: { readonly today: TodayData }): React.JSX.Element {
  const t = useAppT()
  const [where, setWhere] = useState<Where>({ kind: 'home' })
  const home = (): void => setWhere({ kind: 'home' })
  const lesson = today.lesson
  if (today.firstDay) {
    if (where.kind === 'lesson' && lesson !== null) return <LearnSection open={{ lessonId: lesson.lesson.lesson.id, onLeave: home }} />
    return <EmptyReview onStart={lesson === null ? null : () => setWhere({ kind: 'lesson' })} />
  }
  switch (where.kind) {
    case 'session':
      return <FreeSession today={today} title={where.title} turns={where.turns} onExit={home} />
    case 'words':
      return <WordsScreen onBack={home} />
    case 'errors':
      return <ErrorsScreen today={today} onBack={home} onTrain={(turns) => setWhere({ kind: 'session', title: t('errors.title'), turns })} />
    case 'idioms':
      return <IdiomsScreen today={today} mine onBack={home} />
    case 'stories':
      return <StoriesScreen onBack={home} />
    default:
      return <ReviewHome today={today} onSession={(title, turns) => setWhere({ kind: 'session', title, turns })} onWords={() => setWhere({ kind: 'words' })} onErrors={() => setWhere({ kind: 'errors' })} onIdioms={() => setWhere({ kind: 'idioms' })} onStories={() => setWhere({ kind: 'stories' })} />
  }
}

function ReviewReady(): React.JSX.Element {
  const t = useAppT()
  const today = useToday()
  if (today === null) return <EmptyState icon="repeat" title={t('common.loading')} />
  return <ReviewLoaded today={today} />
}

/** Review: free training without a limit, and the learner's words, mistakes and idioms. Each state of the course has its own screen (`CourseGate`). */
export function ReviewScreen(): React.JSX.Element {
  return <CourseGate>{() => <ReviewReady />}</CourseGate>
}
