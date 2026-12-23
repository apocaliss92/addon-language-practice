import { useState } from 'react'
import { View } from 'react-native'
import { EmptyState, ScreenToolbar } from '@dominevo/viewer-kit'
import { CourseGate } from '../CourseGate.js'
import { LearnSection } from '../LearnSection.js'
import { usableActivities } from '../model/today/activities.js'
import { usePractice } from '../practice.js'
import { useAppT } from '../use-t.js'
import { ActivitiesScreen } from './ActivitiesScreen.js'
import { IdiomDetail } from '../review/IdiomDetail.js'
import { ReviewSession } from './ReviewSession.js'
import { TodayHome } from './TodayHome.js'
import { useIdiomOfDay } from './use-idiom-of-day.js'
import { useReviewDraft } from './use-review-draft.js'
import { useToday, type TodayData } from './use-today.js'

/** An empty Today still carries its own name in the header, like every other tab. */
function TodayFrame({ children }: { readonly children: React.ReactNode }): React.JSX.Element {
  const t = useAppT()
  return (
    <View style={{ flex: 1 }}>
      <ScreenToolbar title={t('app.sections.today')} />
      {children}
    </View>
  )
}

type View_ = 'home' | 'activities' | 'session' | 'idiom' | 'lesson'

function TodayLoaded({ today }: { readonly today: TodayData }): React.JSX.Element {
  const [view, setView] = useState<View_>('home')
  const draft = useReviewDraft()
  const idiom = useIdiomOfDay(today.pair, today.progress.level ?? null, today.day)
  const home = (): void => setView('home')
  if (view === 'session') return <ReviewSession today={today} onExit={home} />
  if (view === 'activities' && draft !== null) return <ActivitiesScreen draft={draft} onBack={home} />
  if (view === 'idiom' && idiom !== null) return <IdiomDetail idiom={idiom} today={today} onBack={home} />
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
  return (
    <TodayFrame>
      <EmptyState icon="calendar" title={t('today.firstTitle')} body={t('today.firstBody')} {...(action === undefined ? {} : { action })} />
    </TodayFrame>
  )
}

/**
 * An empty plan: nothing to review, or every activity the learner chose is one this phone cannot do (then the
 * screen says so and opens the activities to change them).
 */
function EmptyPlan({ unavailable }: { readonly unavailable: boolean }): React.JSX.Element {
  const t = useAppT()
  const draft = useReviewDraft()
  const [open, setOpen] = useState(false)
  if (open && draft !== null) return <ActivitiesScreen draft={draft} onBack={() => setOpen(false)} />
  return (
    <TodayFrame>
      {!unavailable ? (
        <EmptyState icon="check" title={t('today.nothingTitle')} body={t('today.nothingBody')} />
      ) : (
        <EmptyState icon="settings" title={t('today.unavailableTitle')} body={t('today.unavailableBody')} action={{ label: t('today.unavailableAction'), onPress: () => setOpen(true) }} />
      )}
    </TodayFrame>
  )
}

/**
 * Today: the daily review. Each state of the course has its own screen: still loading, the app too old, no language
 * chosen, the progress of a chosen language still loading, the course unreachable or unreadable, the first day
 * (nothing learned yet), nothing to review, and activities this phone cannot do; offline with the units on the phone
 * is the review itself with a line saying so.
 */
export function TodayScreen(): React.JSX.Element {
  return <CourseGate>{() => <TodayReady />}</CourseGate>
}

function TodayReady(): React.JSX.Element {
  const t = useAppT()
  const { progress } = usePractice()
  const today = useToday()
  if (progress === null || today === null) return <EmptyState icon="calendar" title={t('common.loading')} />
  if (today.firstDay) return <FirstDay today={today} />
  if (today.plan.total === 0) return <EmptyPlan unavailable={usableActivities(progress.activities, today.voice).length === 0} />
  return <TodayLoaded today={today} />
}
