import { Text, View } from 'react-native'
import { Button } from '@dominevo/viewer-kit'
import { useTheme } from '../theme.js'
import { Bar } from './Bar.js'

export interface ContinueCardProps {
  readonly kicker: string
  readonly title: string
  /** 0..1 of the lesson done; null for a lesson not started (no bar, no count). */
  readonly fraction: number | null
  readonly count: string | null
  readonly action: string
  readonly onPress: () => void
}

/** The one thing to do next: the lesson, how far it is and a single button. */
export function ContinueCard({ kicker, title, fraction, count, action, onPress }: ContinueCardProps): React.JSX.Element {
  const { colors, spacing, radius, typography } = useTheme()
  return (
    <View style={{ gap: spacing.lg, padding: spacing.xl, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }}>
      <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.lg }}>{kicker}</Text>
      <Text style={{ color: colors.foreground, fontSize: typography.size.xxl, fontWeight: typography.weight.bold }}>{title}</Text>
      {fraction === null ? null : <Bar fraction={fraction} />}
      {count === null ? null : <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.lg }}>{count}</Text>}
      <Button label={action} size="lg" onPress={onPress} testID="continue" />
    </View>
  )
}
