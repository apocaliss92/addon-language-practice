import { Text, View } from 'react-native'
import type { Exercise } from '../../shared/content-schema.js'
import { PickBody } from './PickBody.js'
import { useTheme } from '../theme.js'

type Reading = Extract<Exercise, { readonly type: 'reading' }>

export interface ReadingBodyProps {
  readonly exercise: Reading
  readonly picks: readonly (number | null)[]
  readonly checked: boolean
  readonly onPick: (question: number, option: number) => void
}

/** The passage is the prompt above; each question under it is a pick-one, and the whole exercise is right only when every question is. */
export function ReadingBody({ exercise, picks, checked, onPick }: ReadingBodyProps): React.JSX.Element {
  const { colors, spacing, typography } = useTheme()
  return (
    <View style={{ gap: spacing.xl }}>
      {exercise.questions.map((question, q) => (
        <View key={question.prompt} style={{ gap: spacing.lg }}>
          <Text style={{ color: colors.foreground, fontSize: typography.size.xl, fontWeight: typography.weight.medium }}>{question.prompt}</Text>
          <PickBody options={question.options} order={question.options.map((_, i) => i)} picked={picks[q] ?? null} answer={checked ? question.answer : null} onPick={(option) => onPick(q, option)} />
        </View>
      ))}
    </View>
  )
}
