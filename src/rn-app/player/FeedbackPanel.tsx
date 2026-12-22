import { ScrollView, Text, View, useWindowDimensions } from 'react-native'
import { Icon } from '@dominevo/viewer-kit'
import type { Feedback } from '../model/feedback.js'
import { useTheme } from '../theme.js'
import { useAppT } from '../use-t.js'

/** The share of the window the panel may take before it scrolls: the button under it stays on screen at any text size. */
const MAX_SHARE = 0.4

/** Under an answered exercise: right or not right (icon and words), the right form, why, and whether it comes back. */
export function FeedbackPanel({ feedback }: { readonly feedback: Feedback }): React.JSX.Element {
  const t = useAppT()
  const { colors, spacing, typography } = useTheme()
  const { height } = useWindowDimensions()
  const tone = feedback.tone === 'good' ? colors.success : colors.danger
  return (
    <ScrollView style={{ maxHeight: height * MAX_SHARE }} contentContainerStyle={{ gap: spacing.lg }} testID="feedback">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.lg }}>
        <Icon name={feedback.tone === 'good' ? 'circle-check' : 'circle-x'} size={typography.size.xxl} color={tone} />
        <Text style={{ flexShrink: 1, color: tone, fontSize: typography.size.xl, fontWeight: typography.weight.bold }}>{t(feedback.title)}</Text>
      </View>
      {feedback.note === null ? null : <Text style={{ color: colors.foreground, fontSize: typography.size.lg }}>{t(feedback.note.key, { answer: feedback.note.answer })}</Text>}
      {feedback.answer === null ? null : (
        <View style={{ gap: spacing.sm }}>
          <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.lg }}>{t('player.rightForm')}</Text>
          <Text style={{ color: colors.foreground, fontSize: typography.size.xl, fontWeight: typography.weight.bold }}>{feedback.answer}</Text>
        </View>
      )}
      <Text style={{ color: colors.foreground, fontSize: typography.size.lg, lineHeight: typography.size.xl + spacing.sm }}>{feedback.explanation}</Text>
      {feedback.again ? <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.lg }}>{t('player.comesBack')}</Text> : null}
    </ScrollView>
  )
}
