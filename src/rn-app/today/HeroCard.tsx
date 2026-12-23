import { Text, View } from 'react-native'
import { Icon } from '@dominevo/viewer-kit'
import { ProgressRing } from '../kit.js'
import type { WeekCell } from '../model/today/week.js'
import { plural } from '../plural.js'
import { useTheme } from '../theme.js'
import { useAppT } from '../use-t.js'

const RING = 76
const RING_STROKE = 6
const DAY_DISC = 30

export interface HeroCardProps {
  readonly total: number
  readonly done: number
  readonly finished: boolean
  /** The line under the title: how many exercises, and about how long, or how long it took. */
  readonly body: string
  readonly streak: number
  readonly week: readonly WeekCell[]
}

function DayDisc({ cell, label }: { readonly cell: WeekCell; readonly label: string }): React.JSX.Element {
  const { colors, typography, radius, spacing } = useTheme()
  const fill = cell.practised ? colors.primary : 'transparent'
  return (
    <View style={{ alignItems: 'center', gap: spacing.sm, flex: 1 }}>
      <View
        accessibilityLabel={label}
        style={{ width: DAY_DISC, height: DAY_DISC, borderRadius: radius.pill, backgroundColor: fill, borderWidth: 1, borderStyle: cell.today && !cell.practised ? 'dashed' : 'solid', borderColor: cell.practised || cell.today ? colors.primary : colors.border, alignItems: 'center', justifyContent: 'center' }}
      >
        {cell.practised ? <Icon name="check" size={typography.size.lg} color={colors.primaryForeground} /> : null}
      </View>
      <Text style={{ color: cell.today ? colors.foreground : colors.foregroundMuted, fontSize: typography.size.md, fontWeight: cell.today ? typography.weight.bold : typography.weight.regular }}>{label}</Text>
    </View>
  )
}

/** The review of the day as one card: the ring of what is done, what it holds, the streak, and the week with the days practised. */
export function HeroCard({ total, done, finished, body, streak, week }: HeroCardProps): React.JSX.Element {
  const t = useAppT()
  const { colors, spacing, radius, typography } = useTheme()
  return (
    <View testID="today-hero" style={{ gap: spacing.xl, padding: spacing.xl, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xl }}>
        <ProgressRing value={total === 0 ? 0 : done / total} size={RING} strokeWidth={RING_STROKE} label={finished ? t('today.doneTitle') : `${done}/${total}`}>
          {finished ? <Icon name="check" size={typography.size.xxl} color={colors.primary} /> : <Text style={{ color: colors.foreground, fontSize: typography.size.lg, fontWeight: typography.weight.bold }}>{`${done}/${total}`}</Text>}
        </ProgressRing>
        <View style={{ flex: 1, gap: spacing.sm }}>
          <Text style={{ color: colors.foreground, fontSize: typography.size.xl, fontWeight: typography.weight.bold }}>{finished ? t('today.doneTitle') : t('today.heroTitle')}</Text>
          <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.lg }}>{body}</Text>
          {streak > 0 ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: spacing.sm, paddingVertical: spacing.sm, paddingHorizontal: spacing.lg, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border }}>
              <Icon name="flame" size={typography.size.md} color={colors.primary} />
              <Text testID="today-streak" style={{ color: colors.foreground, fontSize: typography.size.md, fontWeight: typography.weight.medium }}>{plural(t, 'today.streak', streak)}</Text>
            </View>
          ) : null}
        </View>
      </View>
      <View style={{ flexDirection: 'row' }}>
        {week.map((cell) => (
          <DayDisc key={cell.day} cell={cell} label={t(`day.${cell.weekday}`).slice(0, 1).toUpperCase()} />
        ))}
      </View>
    </View>
  )
}
