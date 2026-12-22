import { useState } from 'react'
import { Text, View } from 'react-native'
import { Button, Icon, KitScreenScroll } from '@dominevo/viewer-kit'
import { RATING, type Rating } from '../../shared/fsrs.js'
import { termShown, type CardView } from '../model/level-flow.js'
import { intervalsOf, type Interval } from '../model/today/intervals.js'
import type { GroupId } from '../model/today/plan.js'
import type { SaveNotice } from '../model/save-notice.js'
import { SaveNoticeLine } from '../path/SaveNoticeLine.js'
import { GROUP_ICONS } from './PlanList.js'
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
export interface CardStepProps {
  readonly card: CardView
  readonly cardId: string
  /** Why the card is in the plan: shown as a badge on the card. */
  readonly group: GroupId
  readonly progress: Progress
  /** Set while the last rating is not safely stored yet. */
  readonly saving: SaveNotice | null
  readonly onRate: (rating: Rating) => void
}

export function CardStep({ card, cardId, group, progress, saving, onRate }: CardStepProps): React.JSX.Element {
  const t = useAppT()
  const { colors, spacing, typography, radius } = useTheme()
  const [shown, setShown] = useState(false)
  const intervals = intervalsOf(progress, cardId, new Date())
  const say = (interval: Interval): string => t(`interval.${interval.unit}.${interval.n === 1 ? 'one' : 'other'}`, { n: interval.n })
  const example = card.item.examples[0]
  const noun = card.item.kind === 'word' && card.item.pos === 'noun' ? card.item : null
  const gender = noun?.gender === undefined || noun.pluralOnly === true ? null : noun.gender
  const plural = typeof noun?.plural === 'string' ? noun.plural : null
  return (
    <View style={{ flex: 1 }}>
      <KitScreenScroll contentContainerStyle={{ padding: spacing.xl, gap: spacing.xl, flexGrow: 1 }}>
        <View testID="card-front" style={{ flexGrow: 1, minHeight: 360, justifyContent: 'center', gap: spacing.lg, padding: spacing['2xl'], borderRadius: radius.xl, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }}>
          <View style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderRadius: radius.pill, backgroundColor: colors.surfaceHover }}>
            <Icon name={GROUP_ICONS[group]} size={16} color={colors.foregroundMuted} />
            <Text testID="card-group" style={{ color: colors.foregroundMuted, fontSize: typography.size.md }}>{t(`today.group.${group}`)}</Text>
          </View>
          <Text style={{ color: colors.foreground, fontSize: typography.size.xxl, fontWeight: typography.weight.bold }}>{termShown(card.item, card.language)}</Text>
          {shown ? (
            <View style={{ gap: spacing.md }}>
              {gender === null ? null : <Text testID="card-gender" style={{ color: colors.foregroundMuted, fontSize: typography.size.lg }}>{t(`gender.${gender}`)}</Text>}
              {plural === null ? null : <Text testID="card-plural" style={{ color: colors.foregroundMuted, fontSize: typography.size.lg }}>{t('card.plural', { form: plural })}</Text>}
              <Text style={{ color: colors.foreground, fontSize: typography.size.xl }}>{card.item.meaning}</Text>
              {example === undefined ? null : <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.lg }}>{example.text}</Text>}
            </View>
          ) : null}
        </View>
      </KitScreenScroll>
      <View style={{ padding: spacing.xl, gap: spacing.lg, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.backgroundElevated }}>
        <SaveNoticeLine notice={saving} />
        {shown ? (
          <>
            <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.md, textAlign: 'center' }}>{t('session.remember')}</Text>
            <View style={{ flexDirection: 'row', gap: spacing.md }}>
              {RATINGS.map(([name, rating]) => (
                <View key={name} style={{ flex: 1, gap: spacing.sm }}>
                  <Button label={t(`session.rate.${name}`)} kind={name === 'good' ? 'primary' : 'secondary'} grow onPress={() => onRate(rating)} testID={`rate-${name}`} />
                  {intervals === null ? null : <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.sm, textAlign: 'center' }}>{say(intervals[name])}</Text>}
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
