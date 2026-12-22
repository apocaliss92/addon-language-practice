import { Pressable, Text, View } from 'react-native'
import { KitScreenScroll, ScreenToolbar } from '@dominevo/viewer-kit'
import type { Idiom } from '../../shared/content-schema.js'
import { useTheme } from '../theme.js'
import { useAppT } from '../use-t.js'

/** The idiom of the day as a card: the idiom, and what it says word for word. Pressing it opens the idiom. */
export function IdiomCard({ idiom, onPress }: { readonly idiom: Idiom; readonly onPress: () => void }): React.JSX.Element {
  const t = useAppT()
  const { colors, spacing, radius, typography } = useTheme()
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={idiom.term} onPress={onPress} testID="today-idiom" style={{ gap: spacing.md, padding: spacing.xl, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }}>
      <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.lg }}>{t('today.idiom')}</Text>
      <Text style={{ color: colors.foreground, fontSize: typography.size.xl, fontWeight: typography.weight.bold }}>{idiom.term}</Text>
      <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.lg }}>{t('today.idiomLiteral', { text: idiom.literal })}</Text>
    </Pressable>
  )
}

function Block({ title, text }: { readonly title: string; readonly text: string }): React.JSX.Element {
  const { colors, spacing, typography } = useTheme()
  return (
    <View style={{ gap: spacing.sm }}>
      <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.md }}>{title}</Text>
      <Text style={{ color: colors.foreground, fontSize: typography.size.lg }}>{text}</Text>
    </View>
  )
}

/** One idiom, whole: how it reads word for word, what it means, how it is used and its examples. */
export function IdiomView({ idiom, onBack }: { readonly idiom: Idiom; readonly onBack: () => void }): React.JSX.Element {
  const t = useAppT()
  const { colors, spacing, typography } = useTheme()
  return (
    <View style={{ flex: 1 }}>
      <ScreenToolbar title={t('idiomView.title')} onBack={onBack} />
      <KitScreenScroll contentContainerStyle={{ padding: spacing.xl, gap: spacing.xl }}>
        <Text style={{ color: colors.foreground, fontSize: typography.size.xl, fontWeight: typography.weight.bold }}>{idiom.term}</Text>
        <Block title={t('idiomView.meaning')} text={idiom.meaning} />
        <Block title={t('idiomView.literal')} text={idiom.literal} />
        {idiom.equivalent === undefined ? null : <Block title={t('idiomView.equivalent')} text={idiom.equivalent} />}
        <Block title={t('idiomView.usage')} text={idiom.usage} />
        <View style={{ gap: spacing.md }}>
          <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.md }}>{t('idiomView.examples')}</Text>
          {idiom.examples.map((example) => (
            <View key={example.text} style={{ gap: spacing.sm }}>
              <Text style={{ color: colors.foreground, fontSize: typography.size.lg }}>{example.text}</Text>
              <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.md }}>{example.translation}</Text>
            </View>
          ))}
        </View>
      </KitScreenScroll>
    </View>
  )
}
