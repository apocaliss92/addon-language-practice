import { Text, View } from 'react-native'
import { Icon } from '@dominevo/viewer-kit'
import { useTheme } from '../theme.js'

/** A short line in a bordered card, with an icon: offline, a paused lesson. The words carry the meaning; the icon only points at it. */
export function Notice({ icon, text, testID }: { readonly icon: string; readonly text: string; readonly testID?: string }): React.JSX.Element {
  const { colors, spacing, radius, typography } = useTheme()
  return (
    <View testID={testID} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.lg, padding: spacing.xl, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }}>
      <Icon name={icon} size={typography.size.xl} color={colors.foregroundMuted} />
      <Text style={{ flex: 1, color: colors.foreground, fontSize: typography.size.lg, lineHeight: typography.size.xl + spacing.sm }}>{text}</Text>
    </View>
  )
}
