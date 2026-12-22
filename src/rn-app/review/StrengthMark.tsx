import { Text, View } from 'react-native'
import type { Strength } from '../model/review/strength.js'
import { useTheme } from '../theme.js'
import { useAppT } from '../use-t.js'

const FILLED: Readonly<Record<Strength, number>> = { new: 0, unsure: 1, good: 2, sure: 3 }
const SEGMENTS = [1, 2, 3] as const

/** How well a word is known: three segments and the word for it, so the segments are never the only sign. */
export function StrengthMark({ strength }: { readonly strength: Strength }): React.JSX.Element {
  const t = useAppT()
  const { colors, spacing, radius, typography } = useTheme()
  return (
    <View style={{ alignItems: 'flex-end', gap: spacing.sm }}>
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        {SEGMENTS.map((n) => (
          <View key={n} style={{ width: 20, height: 8, borderRadius: radius.pill, borderWidth: 1, borderColor: n <= FILLED[strength] ? colors.primary : colors.foregroundMuted, backgroundColor: n <= FILLED[strength] ? colors.primary : 'transparent' }} />
        ))}
      </View>
      <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.md }}>{t(`words.strength.${strength}`)}</Text>
    </View>
  )
}
