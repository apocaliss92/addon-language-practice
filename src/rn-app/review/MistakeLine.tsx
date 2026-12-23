import { Text, View } from 'react-native'
import { Icon } from '@dominevo/viewer-kit'
import { useTheme } from '../theme.js'
import { ListenButton } from '../voice/ListenButton.js'

export interface MistakeLineProps {
  /** The right form to remember. */
  readonly line: string
  /** Why it is that. */
  readonly explanation: string
  /** The wrong answer that was given, struck through above the right one; '' when there is none worth showing. */
  readonly wrong: string
  /** The right form for the phone to read, or null when it has none worth reading. The wrong answer is never read. */
  readonly speech: string | null
  readonly last: boolean
  readonly testID?: string
}

/** One mistake in the list of mistakes: the wrong answer struck through, the right one under it, then the reason. */
export function MistakeLine({ line, explanation, wrong, speech, last, testID }: MistakeLineProps): React.JSX.Element {
  const { colors, spacing, typography } = useTheme()
  const mark = spacing.xl
  return (
    <View testID={testID} style={{ padding: spacing.xl, gap: spacing.sm, borderBottomWidth: last ? 0 : 1, borderBottomColor: colors.borderSubtle }}>
      {wrong === '' ? null : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.lg }}>
          <Icon name="x" size={mark} color={colors.foregroundMuted} />
          <Text testID={testID === undefined ? undefined : `${testID}-wrong`} style={{ flex: 1, color: colors.foregroundMuted, fontSize: typography.size.lg, textDecorationLine: 'line-through' }}>
            {wrong}
          </Text>
        </View>
      )}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.lg }}>
        <Icon name="check" size={mark} color={colors.primary} />
        <Text style={{ flex: 1, color: colors.foreground, fontSize: typography.size.xl, fontWeight: typography.weight.bold }}>{line}</Text>
        {speech === null ? null : <ListenButton text={speech} place="errors.mistake" testID={testID === undefined ? undefined : `${testID}-play`} />}
      </View>
      <Text style={{ paddingLeft: mark + spacing.lg, color: colors.foregroundMuted, fontSize: typography.size.lg }}>{explanation}</Text>
    </View>
  )
}
