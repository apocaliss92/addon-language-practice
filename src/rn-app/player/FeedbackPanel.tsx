import { ScrollView, Text, View, useWindowDimensions } from 'react-native'
import { Icon } from '@dominevo/viewer-kit'
import type { Feedback } from '../model/feedback.js'
import { useTheme } from '../theme.js'
import { useAppT } from '../use-t.js'
import { ListenButton } from '../voice/ListenButton.js'

/** The share of the window the panel may take before it scrolls: the button under it stays on screen at any text size. */
const MAX_SHARE = 0.4

export interface FeedbackPanelProps {
  readonly feedback: Feedback
  /** The right form in the learned language, for the phone to read now that the answer is given; null when there is none. */
  readonly speech: string | null
}

/**
 * Under an answered exercise: right or not right (icon and words), the right form, why, and whether it comes back. The play
 * button says what is written beside it: next to the right form when that is the text it reads, else on a line of its own
 * that writes the text (a gender is answered "masculine" and read "der Zug"). With no right form shown (a right answer) it
 * sits at the end of the first line.
 */
export function FeedbackPanel({ feedback, speech }: FeedbackPanelProps): React.JSX.Element {
  const t = useAppT()
  const { colors, spacing, typography } = useTheme()
  const { height } = useWindowDimensions()
  const tone = feedback.tone === 'good' ? colors.success : colors.danger
  const play = speech === null ? null : <ListenButton text={speech} place="feedback" testID="feedback-play" />
  return (
    <ScrollView style={{ maxHeight: height * MAX_SHARE }} contentContainerStyle={{ gap: spacing.lg }} testID="feedback">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.lg }}>
        <Icon name={feedback.tone === 'good' ? 'circle-check' : 'circle-x'} size={typography.size.xxl} color={tone} />
        <Text style={{ flexShrink: 1, flexGrow: 1, color: tone, fontSize: typography.size.xl, fontWeight: typography.weight.bold }}>{t(feedback.title)}</Text>
        {feedback.answer === null ? play : null}
      </View>
      {feedback.note === null ? null : <Text style={{ color: colors.foreground, fontSize: typography.size.lg }}>{t(feedback.note.key, { answer: feedback.note.answer })}</Text>}
      {feedback.answer === null ? null : (
        <View style={{ gap: spacing.sm }}>
          <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.lg }}>{t('player.rightForm')}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
            <Text style={{ flex: 1, color: colors.foreground, fontSize: typography.size.xl, fontWeight: typography.weight.bold }}>{feedback.answer}</Text>
            {speech === feedback.answer ? play : null}
          </View>
          {speech === null || speech === feedback.answer ? null : (
            <View testID="feedback-spoken" style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
              <Text style={{ flex: 1, color: colors.foreground, fontSize: typography.size.xl }}>{speech}</Text>
              {play}
            </View>
          )}
        </View>
      )}
      <Text style={{ color: colors.foreground, fontSize: typography.size.lg, lineHeight: typography.size.xl + spacing.sm }}>{feedback.explanation}</Text>
      {feedback.again ? <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.lg }}>{t('player.comesBack')}</Text> : null}
    </ScrollView>
  )
}
