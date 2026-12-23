import { useEffect, useRef, useState } from 'react'
import { View } from 'react-native'
import { ScreenToolbar, logger } from '@dominevo/viewer-kit'
import type { Rating } from '../../shared/fsrs.js'
import type { Language } from '../../shared/content-schema.js'
import { completeReview, recordAnswer, reviewWord } from '../../shared/progress.js'
import { groupOf, type Outcome } from '../model/session.js'
import { saveNotice } from '../model/save-notice.js'
import { startClock, tick, minutesOf } from '../model/today/active.js'
import { intervalsOf } from '../model/today/intervals.js'
import { markerText } from '../model/today/markers.js'
import { addSitting } from '../model/today/minutes.js'
import { activityOf } from '../model/today/activities.js'
import { turnsOf, type Turn } from '../model/today/run.js'
import { Bar } from '../path/Bar.js'
import { usePractice } from '../practice.js'
import { usePushedScreen } from '../pushed-screen.js'
import { useTheme } from '../theme.js'
import { useAppT } from '../use-t.js'
import { SourcesOver } from '../dictionary/SourcesOver.js'
import { CardStep } from './CardStep.js'
import { ExerciseStep } from './ExerciseStep.js'
import { useTurnQueue } from './use-turn-queue.js'
import type { TodayData } from './use-today.js'

/** What the toolbar says the turn is: Cards, or the activity of the exercise. */
function whatOf(turn: Turn, today: TodayData, t: ReturnType<typeof useAppT>): string {
  if (turn.kind === 'card') return t('session.cards')
  const exercise = today.pool.find((p) => p.exercise.id === turn.id)?.exercise
  return exercise === undefined ? '' : t(`activities.${activityOf(exercise)}`)
}

const NAMESPACE = 'language-practice'

/**
 * The review sitting. Its queue is taken once, when it starts (what is not done yet, in the plan's order); the day is
 * the one it started on, with the plan it started from (the header and the bar do not follow the clock to another
 * day while it is open); the minutes are the time the learner was active, recorded once when it ends.
 */
export function ReviewSession({ today, onExit }: { readonly today: TodayData; readonly onExit: () => void }): React.JSX.Element | null {
  const t = useAppT()
  const { spacing } = useTheme()
  const practice = usePractice()
  const { update, modules, pair } = practice
  // The sitting's day, zone and plan are taken once: Today moving to another day does not change a sitting in progress.
  const [start] = useState(() => ({ day: today.day, zone: today.zone, plan: today.plan, turns: turnsOf(today.plan) }))
  const [clock, setClock] = useState(() => startClock(Date.now()))
  const { day, zone, plan } = start
  const recorded = useRef(false)
  // The back handler may be the first one the host saw: it reads what is current through this.
  const latest = useRef({ clock, deviceId: today.phone.deviceId })
  latest.current = { clock, deviceId: today.phone.deviceId }
  const language: Language = modules.find((m) => `${m.from}-${m.to}` === pair)?.to ?? 'en'

  const finish = (): void => {
    if (!recorded.current) {
      recorded.current = true
      const minutes = minutesOf(latest.current.clock)
      const deviceId = latest.current.deviceId
      if (minutes > 0 && deviceId !== null) update((p, now) => addSitting(p, day, deviceId, minutes, now))
    }
    onExit()
  }
  usePushedScreen(true, finish)

  const poolEntry = (turn: Turn): TodayData['pool'][number] | undefined => (turn.kind === 'exercise' ? today.pool.find((p) => p.exercise.id === turn.id) : undefined)
  /** One answer: the mistakes list takes it (graded ones only), and the day's marker counts it for the plan. */
  const outcomeOf = (turn: Turn, kind: Outcome, shown: string | null): void => {
    const found = poolEntry(turn)
    if (found === undefined) return
    const run = today.progress.completed[found.lessonId]?.run ?? 0
    const text = markerText({ kind, id: found.exercise.id, run })
    if (text === null) logger.warn(NAMESPACE, `the answer to ${found.exercise.id} was not marked in the review: its marker is too long`, { day })
    update((p, now) => completeReview(recordAnswer(p, found.exercise.id, kind, shown, now, zone), day, text === null ? [] : [text], now))
  }
  const queue = useTurnQueue(start.turns, {
    who: 'the review',
    day,
    known: (turn) => (turn.kind === 'card' ? today.cards.has(turn.id) : poolEntry(turn) !== undefined),
    groupOf: (turn) => {
      const found = poolEntry(turn)
      return found === undefined ? null : groupOf(found.exercise)
    },
    onHeld: (turn) => outcomeOf(turn, 'skipped', null),
    onSettled: () => setClock((c) => tick(c, Date.now())),
  })
  const { head } = queue
  const card = head?.kind === 'card' ? today.cards.get(head.id) : undefined
  const found = head === undefined ? undefined : poolEntry(head)

  const rate = (rating: Rating): void => {
    if (head === undefined || !queue.claim('rate')) return
    const text = markerText({ kind: 'card', id: head.id, run: 0 })
    if (text === null) logger.warn(NAMESPACE, `the card ${head.id} was not marked in the review: its marker is too long`, { day })
    update((p, now) => completeReview(reviewWord(p, head.id, rating, now, zone), day, text === null ? [] : [text], now))
    queue.next(rating)
  }
  const outcome = (kind: Outcome, shown: string | null): void => {
    if (head === undefined || !queue.claim('outcome')) return
    outcomeOf(head, kind, shown)
  }

  useEffect(() => {
    if (head === undefined) finish()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [head === undefined])

  if (head === undefined) return null
  // Turns passed over so far: the first-time turns that left the queue (a card asked again does not count twice).
  const passed = start.turns.length - queue.queue.filter((q) => !q.again).length
  const done = Math.min(plan.done + passed, plan.total)
  const n = Math.min(done + 1, plan.total)
  return (
    <SourcesOver>
      {(onSources) => (
        <View style={{ flex: 1 }}>
          <ScreenToolbar title={t('session.title')} subtitle={t('session.progress', { n, total: plan.total, what: whatOf(head, today, t) })} onBack={finish} />
          <View style={{ paddingHorizontal: spacing.xl, paddingTop: spacing.lg }}>
            <Bar fraction={plan.total === 0 ? 0 : done / plan.total} />
          </View>
          {card !== undefined ? (
            <CardStep key={`${head.id}:${head.again}`} card={card} group={head.group} intervals={intervalsOf(today.progress, head.id, new Date())} saving={saveNotice(practice)} onRate={rate} onSources={onSources} />
          ) : found !== undefined && !queue.held ? (
            <ExerciseStep key={`${head.id}:${head.again}`} exercise={found.exercise} language={language} seed={`${day}:${head.id}:${head.again}`} saving={saveNotice(practice)} onOutcome={outcome} onNext={() => queue.next(null)} onSkipGroup={queue.skipGroup} />
          ) : null}
        </View>
      )}
    </SourcesOver>
  )
}
