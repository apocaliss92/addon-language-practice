import { useEffect, useRef, useState } from 'react'
import { View } from 'react-native'
import { ScreenToolbar, logger } from '@dominevo/viewer-kit'
import type { Rating } from '../../shared/fsrs.js'
import type { Language } from '../../shared/content-schema.js'
import { completeReview, reviewWord } from '../../shared/progress.js'
import { groupOf, type Outcome, type SkillGroup } from '../model/session.js'
import { saveNotice } from '../model/save-notice.js'
import { startClock, tick, minutesOf } from '../model/today/active.js'
import { markerText } from '../model/today/markers.js'
import { addSitting } from '../model/today/minutes.js'
import { activityOf } from '../model/today/activities.js'
import { firstClaim, settleTurn, turnsOf, type Turn } from '../model/today/run.js'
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
  const [queue, setQueue] = useState<readonly Turn[]>(start.turns)
  const [skipped, setSkipped] = useState<readonly SkillGroup[]>([])
  const [clock, setClock] = useState(() => startClock(Date.now()))
  const { day, zone, plan } = start
  const recorded = useRef(false)
  const claimed = useRef(new Set<string>())
  // The back handler may be the first one the host saw: it reads what is current through this.
  const latest = useRef({ clock, deviceId: today.phone.deviceId })
  latest.current = { clock, deviceId: today.phone.deviceId }
  const language: Language = modules.find((m) => `${m.from}-${m.to}` === pair)?.to ?? 'en'
  const head = queue[0]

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

  const card = head?.kind === 'card' ? today.cards.get(head.id) : undefined
  const found = head?.kind === 'exercise' ? today.pool.find((p) => p.exercise.id === head.id) : undefined
  const group = found === undefined ? null : groupOf(found.exercise)
  const unresolved = head !== undefined && card === undefined && found === undefined
  const held = group !== null && skipped.includes(group)

  // What happens on a turn happens once: a second tap on the same rating, Continue or Skip does nothing.
  const next = (rating: Rating | null): void => {
    if (head === undefined || !firstClaim(claimed.current, 'next', head)) return
    setClock((c) => tick(c, Date.now()))
    setQueue((q) => settleTurn(q, head, rating))
  }
  const mark = (text: string | null, what: string): void => {
    if (text === null) logger.warn(NAMESPACE, `the answer to ${what} was not marked in the review: its marker is too long`, { day })
    else update((p, now) => completeReview(p, day, [text], now))
  }
  const rate = (rating: Rating): void => {
    if (head === undefined || !firstClaim(claimed.current, 'rate', head)) return
    const text = markerText({ kind: 'card', id: head.id, run: 0 })
    if (text === null) logger.warn(NAMESPACE, `the card ${head.id} was not marked in the review: its marker is too long`, { day })
    update((p, now) => completeReview(reviewWord(p, head.id, rating, now, zone), day, text === null ? [] : [text], now))
    next(rating)
  }
  const outcome = (kind: Outcome): void => {
    if (found === undefined || head === undefined || !firstClaim(claimed.current, 'outcome', head)) return
    const run = today.progress.completed[found.lessonId]?.run ?? 0
    mark(markerText({ kind, id: found.exercise.id, run }), found.exercise.id)
  }

  // A turn whose content is gone (or whose group the learner skipped for this review) is passed over, not asked.
  useEffect(() => {
    if (unresolved) {
      logger.warn(NAMESPACE, `the review passed over ${head.kind} ${head.id}: its content is not on this phone any more`, { day })
      next(null)
    }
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
  // Turns passed over so far: the first-time turns that left the queue (a card asked again does not count twice).
  const passed = start.turns.length - queue.filter((q) => !q.again).length
  const done = Math.min(plan.done + passed, plan.total)
  const n = Math.min(done + 1, plan.total)
  return (
    <View style={{ flex: 1 }}>
      <ScreenToolbar title={t('session.title')} subtitle={t('session.progress', { n, total: plan.total, what: whatOf(head, today, t) })} onBack={finish} />
      <View style={{ paddingHorizontal: spacing.xl, paddingTop: spacing.lg }}>
        <Bar fraction={plan.total === 0 ? 0 : done / plan.total} />
      </View>
      {card !== undefined ? (
        <CardStep key={`${head.id}:${head.again}`} card={card} cardId={head.id} group={head.group} progress={today.progress} saving={saveNotice(practice)} onRate={rate} />
      ) : found !== undefined && !held ? (
        <ExerciseStep key={`${head.id}:${head.again}`} exercise={found.exercise} language={language} seed={`${day}:${head.id}`} saving={saveNotice(practice)} onOutcome={outcome} onNext={() => next(null)} onSkipGroup={(g) => setSkipped((s) => [...s, g])} />
      ) : null}
    </View>
  )
}
