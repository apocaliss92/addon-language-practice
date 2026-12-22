import { useState } from 'react'
import { Text, View } from 'react-native'
import { Button, KitScreenScroll } from '@dominevo/viewer-kit'
import { RATING, type Rating } from '../../shared/fsrs.js'
import { termShown, type CardView } from '../model/level-flow.js'
import { intervalsOf, type Interval } from '../model/today/intervals.js'
import { useTheme } from '../theme.js'
import { useAppT } from '../use-t.js'
import type { Progress } from '../../shared/progress.js'

const RATINGS = [
  ['again', RATING.again],
  ['hard', RATING.hard],
  ['good', RATING.good],
  ['easy', RATING.easy],
] as const

/** One card: the term, then the answer, then the four ratings, each with the real time until the card comes back. */
export function CardStep({ card, cardId, progress, onRate }: { readonly card: CardView; readonly cardId: string; readonly progress: Progress; readonly onRate: (rating: Rating) => void }): React.JSX.Element {
  const t = useAppT()
  const { colors, spacing, typography, radius } = useTheme()
  const [shown, setShown] = useState(false)
  const intervals = intervalsOf(progress, cardId, new Date())
  const say = (interval: Interval): string => t(`interval.${interval.unit}.${interval.n === 1 ? 'one' : 'other'}`, { n: interval.n })
  const example = card.item.examples[0]
  return (
    <View style={{ flex: 1 }}>
      <KitScreenScroll contentContainerStyle={{ padding: spacing.xl, gap: spacing.xl }}>
        <View testID="card-front" style={{ alignItems: 'center', gap: spacing.md, padding: spacing['2xl'], borderRadius: radius.xl, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }}>
          <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.md }}>{t('session.cards')}</Text>
          <Text style={{ color: colors.foreground, fontSize: typography.size.xxl, fontWeight: typography.weight.bold, textAlign: 'center' }}>{termShown(card.item, card.language)}</Text>
          {shown ? (
            <View style={{ gap: spacing.md, alignItems: 'center' }}>
              <Text style={{ color: colors.foreground, fontSize: typography.size.xl, textAlign: 'center' }}>{card.item.meaning}</Text>
              {example === undefined ? null : <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.lg, textAlign: 'center' }}>{example.text}</Text>}
            </View>
          ) : null}
        </View>
      </KitScreenScroll>
      <View style={{ padding: spacing.xl, gap: spacing.lg, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.backgroundElevated }}>
        {shown ? (
          <>
            <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.md, textAlign: 'center' }}>{t('session.remember')}</Text>
            <View style={{ flexDirection: 'row', gap: spacing.md }}>
              {RATINGS.map(([name, rating]) => (
                <View key={name} style={{ flex: 1, gap: spacing.sm, alignItems: 'center' }}>
                  <Button label={t(`session.rate.${name}`)} kind={name === 'good' ? 'primary' : 'secondary'} grow onPress={() => onRate(rating)} testID={`rate-${name}`} />
                  {intervals === null ? null : <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.sm }}>{say(intervals[name])}</Text>}
                </View>
              ))}
            </View>
          </>
        ) : (
          <Button label={t('session.show')} onPress={() => setShown(true)} size="lg" testID="card-show" />
        )}
      </View>
    </View>
  )
}
