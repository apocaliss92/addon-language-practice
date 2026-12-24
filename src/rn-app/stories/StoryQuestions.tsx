import { useState } from 'react'
import { Text, View } from 'react-native'
import type { StoryQuestion } from '../../shared/content-schema.js'
import { PickBody } from '../player/PickBody.js'
import { useTheme } from '../theme.js'
import { useAppT } from '../use-t.js'

/** One question: the first pick shows the right answer and why. Nothing is counted and nothing is saved. */
function Question({ question, index }: { readonly question: StoryQuestion; readonly index: number }): React.JSX.Element {
  const t = useAppT()
  const { colors, spacing, typography } = useTheme()
  const [picked, setPicked] = useState<number | null>(null)
  const right = question.options[question.answer] ?? ''
  return (
    <View testID={`story-question-${index}`} style={{ gap: spacing.lg }}>
      <Text style={{ color: colors.foreground, fontSize: typography.size.lg, fontWeight: typography.weight.medium }}>{question.prompt}</Text>
      <PickBody options={question.options} order={question.options.map((_, i) => i)} picked={picked} answer={picked === null ? null : question.answer} onPick={setPicked} />
      {picked === null ? null : (
        <View testID={`story-why-${index}`} style={{ gap: spacing.xs }}>
          <Text style={{ color: colors.foreground, fontSize: typography.size.lg, fontWeight: typography.weight.medium }}>{picked === question.answer ? t('stories.right') : t('stories.wrong', { answer: right })}</Text>
          <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.lg }}>{question.explanation}</Text>
        </View>
      )}
    </View>
  )
}

/** The optional questions of a chapter: the way on stays open under them, answered or not. */
export function StoryQuestions({ questions }: { readonly questions: readonly StoryQuestion[] }): React.JSX.Element | null {
  const t = useAppT()
  const { colors, spacing, typography } = useTheme()
  if (questions.length === 0) return null
  return (
    <View testID="story-questions" style={{ gap: spacing['3xl'] }}>
      <View style={{ gap: spacing.xs }}>
        <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: typography.size.xl, fontWeight: typography.weight.bold }}>{t('stories.questions')}</Text>
        <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.lg }}>{t('stories.questionsNote')}</Text>
      </View>
      {questions.map((question, i) => (
        <Question key={question.prompt} question={question} index={i} />
      ))}
    </View>
  )
}
