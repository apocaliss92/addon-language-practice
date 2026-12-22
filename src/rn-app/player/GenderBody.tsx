import { Pressable, Text, View } from 'react-native'
import { Icon } from '@dominevo/viewer-kit'
import type { Gender, Language } from '../../shared/content-schema.js'
import { genderColour, profileOf } from '../../shared/languages/index.js'
import { useTheme } from '../theme.js'
import { useAppT } from '../use-t.js'

export interface GenderBodyProps {
  readonly language: Language
  readonly picked: Gender | null
  /** After the check: the genders that are right. Null while the learner is still choosing. */
  readonly right: readonly Gender[] | null
  readonly onPick: (gender: Gender) => void
}

/**
 * One row per gender of the language: its article in the gender's colour, and the gender written out, so the
 * colour is never the only way to tell them apart. The colour follows the GENDER through the language profile,
 * never the article's text; a language with more than three classes shows no colour.
 */
export function GenderBody({ language, picked, right, onPick }: GenderBodyProps): React.JSX.Element {
  const t = useAppT()
  const { colors, radius, spacing, typography } = useTheme()
  const profile = profileOf(language)
  const locked = right !== null
  return (
    <View accessibilityRole="radiogroup" style={{ gap: spacing.lg }}>
      {profile.genders.map((entry) => {
        const colour = genderColour(profile, entry.gender)
        const ink = colour === null ? colors.foreground : colors[colour]
        const isRight = right?.includes(entry.gender) === true
        const isWrong = locked && !isRight && picked === entry.gender
        const border = isRight ? colors.success : isWrong ? colors.danger : picked === entry.gender ? colors.primary : colors.border
        const word = isRight ? t('player.optionRight') : isWrong ? t('player.optionWrong') : null
        const label = t(`gender.${entry.gender}`)
        return (
          <Pressable
            key={entry.gender}
            accessibilityRole="radio"
            accessibilityLabel={`${entry.article ?? ''} ${label}${word === null ? '' : `, ${word}`}`.trim()}
            accessibilityState={{ checked: picked === entry.gender, disabled: locked }}
            disabled={locked}
            onPress={() => onPick(entry.gender)}
            style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.lg, padding: spacing.xl, borderRadius: radius.xl, borderWidth: isRight || isWrong || picked === entry.gender ? 2 : 1, borderColor: border, backgroundColor: colors.surface }}
          >
            {entry.article === null ? null : <Text style={{ color: ink, fontSize: typography.size.xxl, fontWeight: typography.weight.bold }}>{entry.article}</Text>}
            <Text style={{ flexShrink: 1, flexGrow: 1, color: colors.foregroundMuted, fontSize: typography.size.lg }}>{label}</Text>
            {isRight ? <Icon name="check" size={typography.size.xl} color={colors.success} /> : null}
            {isWrong ? <Icon name="x" size={typography.size.xl} color={colors.danger} /> : null}
            {word === null ? null : <Text style={{ color: isRight ? colors.success : colors.danger, fontSize: typography.size.md, fontWeight: typography.weight.medium }}>{word}</Text>}
          </Pressable>
        )
      })}
    </View>
  )
}
