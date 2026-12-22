import { TextInput } from 'react-native'
import { useTheme } from '../theme.js'
import { useAppT } from '../use-t.js'

export interface TextBodyProps {
  readonly value: string
  readonly locked: boolean
  readonly tall: boolean
  readonly onChange: (text: string) => void
  /** The keyboard's own button: check the answer. */
  readonly onSubmit: () => void
}

/** The typed answer. Accents and capitals are the learner's to write: nothing is corrected as they type. */
export function TextBody({ value, locked, tall, onChange, onSubmit }: TextBodyProps): React.JSX.Element {
  const t = useAppT()
  const { colors, radius, spacing, typography } = useTheme()
  return (
    <TextInput
      value={value}
      onChangeText={onChange}
      editable={!locked}
      autoCorrect={false}
      autoCapitalize="none"
      placeholder={t('player.typeAnswer')}
      placeholderTextColor={colors.foregroundDisabled}
      multiline={tall}
      returnKeyType="done"
      blurOnSubmit
      onSubmitEditing={onSubmit}
      accessibilityLabel={t('player.typeAnswer')}
      style={{
        color: colors.foreground,
        fontSize: typography.size.xl,
        padding: spacing.lg,
        minHeight: tall ? spacing['3xl'] * 3 : spacing['3xl'] + spacing['2xl'],
        textAlignVertical: tall ? 'top' : 'center',
        borderWidth: 1,
        borderColor: colors.primary,
        backgroundColor: colors.surface,
        borderRadius: radius.xl,
      }}
    />
  )
}
