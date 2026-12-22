import { useMemo, useState } from 'react'
import { Text, View } from 'react-native'
import { EmptyState, KitScreenScroll, ScreenToolbar, useKitTheme } from '@dominevo/viewer-kit'
import { RATING, type Rating } from '../shared/fsrs.js'
import { dueWordIds, reviewWord } from '../shared/progress.js'
import { ContentNotice } from './ContentNotice.js'
import { cardIndex, termShown } from './model/level-flow.js'
import { deviceTimeZone } from '../shared/time-zone.js'
import { usePractice } from './practice.js'
import { usePushedScreen } from './pushed-screen.js'
import { ActionButton, Bar, Note } from './ui.js'
import { useAppT } from './use-t.js'

/** Review: the words that are due, one card at a time, rated Again / Hard / Good / Easy (FSRS schedules the next one). */
export function ReviewSection(): React.JSX.Element {
  const t = useAppT()
  const { colors, spacing, typography } = useKitTheme()
  const { ready, content, modules, pair, progress, update } = usePractice()
  const words = useMemo(() => cardIndex(modules.filter((m) => `${m.from}-${m.to}` === pair)), [modules, pair])
  // The session's queue is taken once, when it starts: rating a card moves its due date, and the queue must not shift under the learner.
  const [queue, setQueue] = useState<readonly string[] | null>(null)
  const [position, setPosition] = useState(0)
  const [revealed, setRevealed] = useState(false)
  // The card session (and its result page) is a pushed screen: no section bar, and Back ends it.
  usePushedScreen(queue !== null, () => setQueue(null))

  if (!ready) return <EmptyState icon="layers" title={t('common.loading')} />
  if (content !== 'ready' && progress !== null) return <ContentNotice icon="layers" />
  if (progress === null || pair === null) return <EmptyState icon="layers" title={t('review.noneTitle')} body={t('review.noneBody')} />

  const due = dueWordIds(progress, new Date()).filter((id) => words.has(id))
  const start = (): void => {
    setQueue(due)
    setPosition(0)
    setRevealed(false)
  }

  if (queue === null) {
    return (
      <View style={{ flex: 1 }}>
        <ScreenToolbar title={t('review.title')} />
        {due.length === 0 ? (
          <EmptyState icon="check" title={t('review.caughtUpTitle')} body={t('review.caughtUpBody')} />
        ) : (
          <EmptyState icon="layers" title={t('review.dueTitle', { n: due.length })} body={t('review.dueBody')} action={{ label: t('review.start'), onPress: start }} />
        )}
      </View>
    )
  }

  const id = queue[position]
  const card = id === undefined ? undefined : words.get(id)
  if (id === undefined || card === undefined) {
    return <EmptyState icon="check" title={t('review.doneTitle')} body={t('review.doneBody', { n: queue.length })} action={{ label: t('common.continue'), onPress: () => setQueue(null) }} />
  }

  const rate = (rating: Rating): void => {
    update((p, now) => reviewWord(p, id, rating, now, deviceTimeZone()))
    setPosition(position + 1)
    setRevealed(false)
  }

  return (
    <View style={{ flex: 1 }}>
      <ScreenToolbar title={t('review.title')} subtitle={t('player.progress', { n: position + 1, total: queue.length })} onBack={() => setQueue(null)} />
      <KitScreenScroll contentContainerStyle={{ padding: spacing.xl, gap: spacing.xl }}>
        <Bar fraction={position / queue.length} />
        <Text style={{ color: colors.foreground, fontSize: typography.size.lg + 12, fontWeight: typography.weight.bold, textAlign: 'center', paddingTop: spacing['3xl'] }}>{termShown(card.item, card.language)}</Text>
        {revealed ? (
          <View style={{ gap: spacing.md }}>
            <Text style={{ color: colors.foreground, fontSize: typography.size.lg + 4, textAlign: 'center' }}>{card.item.meaning}</Text>
            {card.item.examples[0] === undefined ? null : <Note>{card.item.examples[0].text}</Note>}
          </View>
        ) : null}
      </KitScreenScroll>
      <View style={{ padding: spacing.xl, gap: spacing.lg, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.backgroundElevated }}>
        {revealed ? (
          <View style={{ flexDirection: 'row', gap: spacing.md }}>
            {([
              ['again', RATING.again],
              ['hard', RATING.hard],
              ['good', RATING.good],
              ['easy', RATING.easy],
            ] as const).map(([name, rating]) => (
              <View key={name} style={{ flex: 1 }}>
                <ActionButton label={t(`review.${name}`)} tone={name === 'good' ? 'primary' : 'neutral'} onPress={() => rate(rating)} />
              </View>
            ))}
          </View>
        ) : (
          <ActionButton label={t('review.show')} onPress={() => setRevealed(true)} />
        )}
      </View>
    </View>
  )
}
