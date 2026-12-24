import { useState } from 'react'
import { View } from 'react-native'
import { EmptyState, ScreenToolbar } from '@dominevo/viewer-kit'
import type { Rating } from '../../shared/fsrs.js'
import type { Language } from '../../shared/content-schema.js'
import { recordAnswer } from '../../shared/progress.js'
import { groupOf, type Outcome } from '../model/session.js'
import { saveNotice } from '../model/save-notice.js'
import type { Turn } from '../model/today/run.js'
import { ratingIntervals, trainCard } from '../model/review/training.js'
import { usePractice } from '../practice.js'
import { usePushedScreen } from '../pushed-screen.js'
import { plural } from '../plural.js'
import { useAppT } from '../use-t.js'
import { SourcesOver } from '../dictionary/SourcesOver.js'
import { CardStep } from '../today/CardStep.js'
import { ExerciseStep } from '../today/ExerciseStep.js'
import { useTurnQueue } from '../today/use-turn-queue.js'
import type { TodayData } from '../today/use-today.js'


export interface FreeSessionProps {
  readonly today: TodayData
  /** What the toolbar calls this sitting: the mode, or the idiom being practised. */
  readonly title: string
  /** The queue, taken once when the sitting starts. */
  readonly turns: readonly Turn[]
  readonly onExit: () => void
}

/**
 * Free training: the same card, exercise stage and turn guard as the daily review, with no total, no clock and no bar: the
 * learner stops when they like. It never finishes today's review and never records review minutes. A card that was due is
 * rated as the review rates it; one that was not due keeps its date unless it is rated No (`trainCard`). An exercise answer is
 * kept as a training marker, which only the mistakes list reads.
 */
export function FreeSession({ today, title, turns, onExit }: FreeSessionProps): React.JSX.Element {
  const t = useAppT()
  const practice = usePractice()
  const { update, modules, pair } = practice
  const [start] = useState(() => ({ day: today.day, zone: today.zone }))
  const { day, zone } = start
  const [count, setCount] = useState(0)
  const language: Language = modules.find((m) => `${m.from}-${m.to}` === pair)?.to ?? 'en'
  usePushedScreen(true, onExit)

  const poolEntry = (turn: Turn): TodayData['pool'][number] | undefined => (turn.kind === 'exercise' ? today.training.find((p) => p.exercise.id === turn.id) : undefined)
  const queue = useTurnQueue(turns, {
    who: 'free training',
    day,
    known: (turn) => (turn.kind === 'card' ? today.cards.has(turn.id) : poolEntry(turn) !== undefined),
    groupOf: (turn) => {
      const found = poolEntry(turn)
      return found === undefined ? null : groupOf(found.exercise)
    },
    onHeld: () => undefined,
    onSettled: () => setCount((n) => n + 1),
  })
  const { head } = queue

  const rate = (rating: Rating): void => {
    if (head === undefined || !queue.claim('rate')) return
    update((p, now) => trainCard(p, head.id, rating, now, zone, day))
    queue.next(rating)
  }
  const outcome = (kind: Outcome, shown: string | null): void => {
    const found = head === undefined ? undefined : poolEntry(head)
    if (found === undefined || !queue.claim('outcome')) return
    update((p, now) => recordAnswer(p, found.exercise.id, kind, shown, now, zone))
  }

  if (head === undefined) {
    return (
      <View style={{ flex: 1 }}>
        <ScreenToolbar title={title} onBack={onExit} />
        {count === 0 ? <EmptyState icon="layers" title={t('train.nothingTitle')} body={t('train.nothingBody')} action={{ label: t('train.endAction'), onPress: onExit }} /> : <EmptyState icon="check" title={t('train.endTitle')} body={t('train.endBody', { n: count })} action={{ label: t('train.endAction'), onPress: onExit }} />}
      </View>
    )
  }
  const card = head.kind === 'card' ? today.cards.get(head.id) : undefined
  const found = poolEntry(head)
  return (
    <SourcesOver>
      {(onSources) => (
        <View style={{ flex: 1 }}>
          <ScreenToolbar title={title} subtitle={plural(t, 'train.progress', count)} onBack={onExit} />
          {card !== undefined ? (
            <CardStep key={`${head.id}:${head.again}`} card={card} group="free" intervals={ratingIntervals(today.progress, head.id, new Date(), zone, day)} saving={saveNotice(practice)} onRate={rate} onSources={onSources} onStop={onExit} />
          ) : found !== undefined && !queue.held ? (
            <ExerciseStep key={`${head.id}:${head.again}`} exercise={found.exercise} language={language} seed={`${day}:${head.id}:${head.again}`} saving={saveNotice(practice)} onOutcome={outcome} onNext={() => queue.next(null)} onSkipGroup={queue.skipGroup} />
          ) : null}
        </View>
      )}
    </SourcesOver>
  )
}
