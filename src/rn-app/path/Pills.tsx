import { Text, View } from 'react-native'
import { useTheme } from '../theme.js'

/** Small facts about a unit (a grammar tag, a word count): plain pills, no action. */
export function Pills({ labels }: { readonly labels: readonly string[] }): React.JSX.Element | null {
  const { colors, spacing, radius, typography } = useTheme()
  if (labels.length === 0) return null
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md }}>
      {labels.map((label) => (
        <View key={label} style={{ paddingHorizontal: spacing.xl, paddingVertical: spacing.md, borderRadius: radius.pill, backgroundColor: colors.surfaceHover }}>
          <Text style={{ color: colors.foreground, fontSize: typography.size.md, fontWeight: typography.weight.medium }}>{label}</Text>
        </View>
      ))}
    </View>
  )
}
