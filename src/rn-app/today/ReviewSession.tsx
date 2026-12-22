import { useEffect, useRef, useState } from 'react'
import { View } from 'react-native'
import { ScreenToolbar } from '@dominevo/viewer-kit'
import type { Rating } from '../../shared/fsrs.js'
import type { Language } from '../../shared/content-schema.js'
import { completeReview, reviewWord } from '../../shared/progress.js'
import { groupOf, type Outcome, type SkillGroup } from '../model/session.js'
import { saveNotice } from '../model/save-notice.js'
import { startClock, tick, minutesOf } from '../model/today/active.js'
import { markerText } from '../model/today/markers.js'
import { addSitting } from '../model/today/minutes.js'
import { activityOf } from '../model/today/activities.js'
import { afterTurn, turnsOf, type Turn } from '../model/today/run.js'
import { Bar } from '../path/Bar.js'
import { usePractice } from '../practice.js'
import { usePushedScreen } from '../pushed-screen.js'
import { useTheme } from '../theme.js'
import { useAppT } from '../use-t.js'
import { CardStep } from './CardStep.js'
import { ExerciseStep } from './ExerciseStep.js'
import type { TodayData } from './use-today.js'

/** What the toolbar says the turn is: Cards, or the activity of the exercise. */
function whatOf(turn: Turn, today: TodayData, t: ReturnType<typeof useAppT>): string {
  if (turn.kind === 'card') return t('session.cards')
  const exercise = today.pool.find((p) => p.exercise.id === turn.id)?.exercise
  return exercise === undefined ? '' : t(`activities.${activityOf(exercise)}`)
}

/**
 * The review sitting. Its queue is taken once, when it starts (what is not done yet, in the plan's order); the day is
 * the one it started on; the minutes are the time the learner was active, recorded once when it ends.
 */
export function ReviewSession({ today, onExit }: { readonly today: TodayData; readonly onExit: () => void }): React.JSX.Element | null {
  const t = useAppT()
  const { spacing } = useTheme()
  const practice = usePractice()
  const { update, modules, pair } = practice
  const [queue, setQueue] = useState<readonly Turn[]>(() => turnsOf(today.plan))
  const [skipped, setSkipped] = useState<readonly SkillGroup[]>([])
  const [clock, setClock] = useState(() => startClock(Date.now()))
  const day = useRef(today.day).current
  const recorded = useRef(false)
  const language: Language = modules.find((m) => `${m.from}-${m.to}` === pair)?.to ?? 'en'
  const head = queue[0]

  const finish = (): void => {
    if (!recorded.current) {
      recorded.current = true
      const minutes = minutesOf(clock)
      const deviceId = today.phone.deviceId
      if (minutes > 0 && deviceId !== null) update((p, now) => addSitting(p, day, deviceId, minutes, now))
    }
    onExit()
  }
  usePushedScreen(true, finish)

  const card = head?.kind === 'card' ? today.cards.get(head.id) : undefined
  const found = head?.kind === 'exercise' ? today.pool.find((p) => p.exercise.id === head.id) : undefined
  const group = found === undefined ? null : groupOf(found.exercise)
  const unresolved = head !== undefined && card === undefined && found === undefined
  const held = group !== null && skipped.includes(group)

  const next = (rating: Rating | null): void => {
    setClock((c) => tick(c, Date.now()))
    setQueue((q) => afterTurn(q, rating))
  }
  const mark = (text: string | null): void => {
    if (text !== null) update((p, now) => completeReview(p, day, [text], now))
  }
  const rate = (rating: Rating): void => {
    if (head === undefined) return
    const text = markerText({ kind: 'card', id: head.id, run: 0 })
    update((p, now) => completeReview(reviewWord(p, head.id, rating, now, today.zone), day, text === null ? [] : [text], now))
    next(rating)
  }
  const outcome = (kind: Outcome): void => {
    if (found === undefined) return
    const run = today.progress.completed[found.lessonId]?.run ?? 0
    mark(markerText({ kind, id: found.exercise.id, run }))
  }

  // A turn whose content is gone (or whose group the learner skipped for this review) is passed over, not asked.
  useEffect(() => {
    if (unresolved) next(null)
    else if (held && found !== undefined) {
      outcome('skipped')
      next(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unresolved, held, head?.id, head?.again])
  useEffect(() => {
    if (head === undefined) finish()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [head === undefined])

  if (head === undefined) return null
  const n = Math.min(today.plan.done + 1, today.plan.total)
  return (
    <View style={{ flex: 1 }}>
      <ScreenToolbar title={t('session.title')} subtitle={t('session.progress', { n, total: today.plan.total, what: whatOf(head, today, t) })} onBack={finish} />
      <View style={{ paddingHorizontal: spacing.xl, paddingTop: spacing.lg }}>
        <Bar fraction={today.plan.total === 0 ? 0 : today.plan.done / today.plan.total} />
      </View>
      {card !== undefined ? (
        <CardStep key={`${head.id}:${head.again}`} card={card} cardId={head.id} progress={today.progress} onRate={rate} />
      ) : found !== undefined && !held ? (
        <ExerciseStep key={`${head.id}:${head.again}`} exercise={found.exercise} language={language} seed={`${day}:${head.id}`} saving={saveNotice(practice)} onOutcome={outcome} onNext={() => next(null)} onSkipGroup={(g) => setSkipped((s) => [...s, g])} />
      ) : null}
    </View>
  )
}
