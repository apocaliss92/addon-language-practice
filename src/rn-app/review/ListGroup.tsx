import { Text, View } from 'react-native'
import { Section } from '@dominevo/viewer-kit'
import { useTheme } from '../theme.js'

/** A titled group of rows: the title on the left and how many it holds on the right, then the rows in one card. */
export function ListGroup({ title, count, children, testID }: { readonly title: string; readonly count?: string; readonly children: React.ReactNode; readonly testID?: string }): React.JSX.Element {
  const { colors, spacing, typography } = useTheme()
  return (
    <View testID={testID} style={{ gap: spacing.md }}>
      {title === '' ? null : (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: spacing.lg, paddingHorizontal: spacing.md }}>
          <Text style={{ flexShrink: 1, color: colors.foregroundMuted, fontSize: typography.size.lg, fontWeight: typography.weight.medium }}>{title}</Text>
          {count === undefined ? null : <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.lg }}>{count}</Text>}
        </View>
      )}
      <Section>{children}</Section>
    </View>
  )
}
