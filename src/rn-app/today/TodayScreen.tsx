import { useState } from 'react'
import { EmptyState } from '@dominevo/viewer-kit'
import { ContentNotice } from '../ContentNotice.js'
import { LearnSection } from '../LearnSection.js'
import { usePractice } from '../practice.js'
import { useAppT } from '../use-t.js'
import { ActivitiesScreen } from './ActivitiesScreen.js'
import { IdiomView } from './IdiomOfDay.js'
import { ReviewSession } from './ReviewSession.js'
import { TodayHome } from './TodayHome.js'
import { useIdiomOfDay } from './use-idiom-of-day.js'
import { useReviewDraft } from './use-review-draft.js'
import { useToday, type TodayData } from './use-today.js'

type View_ = 'home' | 'activities' | 'session' | 'idiom' | 'lesson'

function TodayLoaded({ today }: { readonly today: TodayData }): React.JSX.Element {
  const [view, setView] = useState<View_>('home')
  const draft = useReviewDraft()
  const idiom = useIdiomOfDay(today.pair, today.progress.level ?? null, today.day)
  const home = (): void => setView('home')
  if (view === 'session') return <ReviewSession today={today} onExit={home} />
  if (view === 'activities' && draft !== null) return <ActivitiesScreen draft={draft} onBack={home} />
  if (view === 'idiom' && idiom !== null) return <IdiomView idiom={idiom} onBack={home} />
  if (view === 'lesson' && today.lesson !== null) return <LearnSection open={{ lessonId: today.lesson.lesson.lesson.id, onLeave: home }} />
  return <TodayHome today={today} idiom={idiom} onStart={() => setView('session')} onActivities={() => setView('activities')} onIdiom={() => setView('idiom')} onLesson={() => setView('lesson')} />
}

/** The first day: nothing learned yet, so nothing to review. The action opens the first lesson. */
function FirstDay({ today }: { readonly today: TodayData }): React.JSX.Element {
  const t = useAppT()
  const [open, setOpen] = useState(false)
  const lesson = today.lesson
  if (open && lesson !== null) return <LearnSection open={{ lessonId: lesson.lesson.lesson.id, onLeave: () => setOpen(false) }} />
  const action = lesson === null ? undefined : { label: t('today.firstAction'), onPress: () => setOpen(true) }
  return <EmptyState icon="calendar" title={t('today.firstTitle')} body={t('today.firstBody')} {...(action === undefined ? {} : { action })} />
}

/**
 * Today: the daily review. Each state of the course has its own screen: still loading, no language chosen,
 * the course unreachable or unreadable, the first day (nothing learned yet), and nothing to review; offline with
 * the units on the phone is the review itself with a line saying so.
 */
export function TodayScreen(): React.JSX.Element {
  const t = useAppT()
  const { ready, content, pair, progress } = usePractice()
  const today = useToday()
  if (!ready) return <EmptyState icon="calendar" title={t('common.loading')} />
  if (pair === null || progress === null) return <EmptyState icon="calendar" title={t('today.noPairTitle')} body={t('today.noPairBody')} />
  if (content !== 'ready') return <ContentNotice icon="layers" />
  if (today === null) return <EmptyState icon="calendar" title={t('common.loading')} />
  if (today.firstDay) return <FirstDay today={today} />
  if (today.plan.total === 0) return <EmptyState icon="check" title={t('today.nothingTitle')} body={t('today.nothingBody')} />
  return <TodayLoaded today={today} />
}
