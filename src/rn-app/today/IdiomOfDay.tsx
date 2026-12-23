import { Pressable, Text, View } from 'react-native'
import type { Idiom } from '../../shared/content-schema.js'
import { useTheme } from '../theme.js'
import { useAppT } from '../use-t.js'
import { LISTEN_TARGET, ListenButton } from '../voice/ListenButton.js'

/**
 * The idiom of the day as a card: the idiom, and what it says word for word. Pressing it opens the idiom. Its play button
 * sits over the card's corner as a sibling of the pressable, so reading the idiom never opens it.
 */
export function IdiomCard({ idiom, onPress }: { readonly idiom: Idiom; readonly onPress: () => void }): React.JSX.Element {
  const t = useAppT()
  const { colors, spacing, radius, typography } = useTheme()
  return (
    <View>
    <Pressable accessibilityRole="button" accessibilityLabel={idiom.term} onPress={onPress} testID="today-idiom" style={{ gap: spacing.md, padding: spacing.xl, paddingRight: spacing.xl + LISTEN_TARGET, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }}>
      <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.lg }}>{t('today.idiom')}</Text>
      <Text style={{ color: colors.foreground, fontSize: typography.size.xl, fontWeight: typography.weight.bold }}>{idiom.term}</Text>
      <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.lg }}>{t('today.idiomLiteral', { text: idiom.literal })}</Text>
    </Pressable>
      <View style={{ position: 'absolute', top: spacing.md, right: spacing.md }}>
        <ListenButton text={idiom.term} place="today.idiom" testID="today-idiom-play" />
      </View>
    </View>
  )
}

