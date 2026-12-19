import type { ReactNode } from 'react'
import { Pressable, Text, View } from 'react-native'
import { useKitTheme } from '@dominevo/viewer-kit'

export type ButtonTone = 'primary' | 'neutral'

export interface ActionButtonProps {
  readonly label: string
  readonly onPress: () => void
  readonly tone?: ButtonTone
  readonly disabled?: boolean
  readonly testID?: string
}

/** The kit has no button: this is one, drawn from the theme tokens only. */
export function ActionButton({ label, onPress, tone = 'primary', disabled = false, testID }: ActionButtonProps): React.JSX.Element {
  const { colors, radius, spacing, typography } = useKitTheme()
  const primary = tone === 'primary'
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      {...(testID === undefined ? {} : { testID })}
      style={{
        height: 48,
        borderRadius: radius.xl,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: spacing.xl,
        backgroundColor: primary ? colors.primaryFill : colors.surface,
        borderWidth: primary ? 0 : 1,
        borderColor: colors.border,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <Text style={{ color: primary ? colors.primaryOn : colors.foreground, fontSize: typography.size.lg, fontWeight: typography.weight.medium }}>{label}</Text>
    </Pressable>
  )
}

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

export interface BadgeProps {
  readonly label: string
}

/** The CEFR level badge: a rounded square in the primary fill. */
export function LevelBadge({ label }: BadgeProps): React.JSX.Element {
  const { colors, radius, typography } = useKitTheme()
  return (
    <View style={{ width: 52, height: 52, borderRadius: radius.xl, backgroundColor: colors.primaryFill, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: colors.primaryOn, fontSize: typography.size.lg + 4, fontWeight: typography.weight.bold }}>{label}</Text>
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
