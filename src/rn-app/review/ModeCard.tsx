import { Pressable, Text, View } from 'react-native'
import { Icon } from '@dominevo/viewer-kit'
import { useTheme } from '../theme.js'

export interface ModeCardProps {
  readonly icon: string
  readonly title: string
  readonly hint: string
  readonly selected: boolean
  /** Why this mode cannot run on this phone, or null. The card then cannot be chosen and says why. */
  readonly unavailable: string | null
  readonly onPress: () => void
  readonly testID?: string
}

/** One way to train, as a radio card: an icon, its name, one line on what it asks, and the radio. */
export function ModeCard({ icon, title, hint, selected, unavailable, onPress, testID }: ModeCardProps): React.JSX.Element {
  const { colors, spacing, radius, typography } = useTheme()
  const ink = unavailable === null ? colors.foreground : colors.foregroundMuted
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ checked: selected, disabled: unavailable !== null }} accessibilityLabel={unavailable === null ? title : `${title}, ${unavailable}`} disabled={unavailable !== null} onPress={onPress} testID={testID} style={{ flexGrow: 1, width: '45%', gap: spacing.sm, padding: spacing.lg, borderRadius: radius.xl, borderWidth: selected ? 2 : 1, borderColor: selected ? colors.primary : colors.border, backgroundColor: selected ? colors.surfaceHover : colors.surface, opacity: unavailable === null ? 1 : 0.7 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Icon name={icon} size={typography.size.xl} color={selected ? colors.primary : colors.foregroundMuted} />
        <View style={{ width: 24, height: 24, borderRadius: radius.pill, borderWidth: 2, borderColor: selected ? colors.primary : colors.foregroundMuted, alignItems: 'center', justifyContent: 'center' }}>
          {selected ? <View style={{ width: 12, height: 12, borderRadius: radius.pill, backgroundColor: colors.primary }} /> : null}
        </View>
      </View>
      <Text style={{ color: ink, fontSize: typography.size.lg, fontWeight: typography.weight.bold }}>{title}</Text>
      <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.md }}>{unavailable ?? hint}</Text>
    </Pressable>
  )
}
