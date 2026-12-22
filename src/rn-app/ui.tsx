import type { ReactNode } from 'react'
import { Pressable, Text, View } from 'react-native'
import { useKitTheme } from '@dominevo/viewer-kit'

export type OptionState = 'idle' | 'selected' | 'right' | 'wrong'

export interface OptionRowProps {
  readonly label: string
  readonly state: OptionState
  readonly onPress: () => void
  readonly disabled?: boolean
  readonly testID?: string
}

/** One answer the learner can pick: a bordered row whose border and wash say selected / right / wrong. */
export function OptionRow({ label, state, onPress, disabled = false, testID }: OptionRowProps): React.JSX.Element {
  const { colors, radius, spacing, typography } = useKitTheme()
  const border = state === 'right' ? colors.success : state === 'wrong' ? colors.danger : state === 'selected' ? colors.primary : colors.border
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      {...(testID === undefined ? {} : { testID })}
      style={{ padding: spacing.xl, borderRadius: radius.xl, borderWidth: 1, borderColor: border, backgroundColor: colors.surface }}
    >
      <Text style={{ color: colors.foreground, fontSize: typography.size.lg }}>{label}</Text>
    </Pressable>
  )
}

export interface WordChipProps {
  readonly label: string
  readonly onPress: () => void
  readonly ghost?: boolean
  readonly disabled?: boolean
}

/** A word in the reorder exercise: in the bank it is a chip, in the answer line it is a filled chip. */
export function WordChip({ label, onPress, ghost = false, disabled = false }: WordChipProps): React.JSX.Element {
  const { colors, radius, spacing, typography } = useKitTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled || ghost}
      onPress={onPress}
      style={{
        paddingVertical: spacing.lg,
        paddingHorizontal: spacing.xl,
        borderRadius: radius.xl,
        borderWidth: 1,
        borderColor: ghost ? colors.borderSubtle : colors.border,
        backgroundColor: ghost ? colors.background : colors.surface,
      }}
    >
      <Text style={{ color: ghost ? colors.foregroundDisabled : colors.foreground, fontSize: typography.size.lg }}>{label}</Text>
    </Pressable>
  )
}

export interface BarProps {
  /** 0..1 */
  readonly fraction: number
}

/** A thin progress bar. */
export function Bar({ fraction }: BarProps): React.JSX.Element {
  const { colors, radius } = useKitTheme()
  const width = `${Math.round(Math.min(1, Math.max(0, fraction)) * 100)}%`
  return (
    <View style={{ height: 6, borderRadius: radius.pill, backgroundColor: colors.surfaceHover, overflow: 'hidden' }}>
      <View style={{ height: 6, width, borderRadius: radius.pill, backgroundColor: colors.primary }} />
    </View>
  )
}

export interface NoteProps {
  readonly children: ReactNode
}

/** A quiet line of explanation: why something is off, what the build cannot do yet. */
export function Note({ children }: NoteProps): React.JSX.Element {
  const { colors, typography } = useKitTheme()
  return <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.sm }}>{children}</Text>
}
