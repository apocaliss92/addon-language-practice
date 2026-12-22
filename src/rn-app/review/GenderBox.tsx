import { Text, View } from 'react-native'
import type { Gender, Language } from '../../shared/content-schema.js'
import { genderColour, profileOf } from '../../shared/languages/index.js'
import { useTheme } from '../theme.js'

/**
 * The article of a noun in a box whose border follows the GENDER (never the article's text), so a gender keeps one colour
 * across languages and lists. The gender is always written beside it where there is room (`CardStep`), so the colour is never the
 * only sign. A language with more than three classes, or a noun without a gender, gets a plain border.
 */
export function GenderBox({ article, gender, language, small = false }: { readonly article: string; readonly gender: Gender | undefined; readonly language: Language; readonly small?: boolean }): React.JSX.Element {
  const { colors, radius, spacing, typography } = useTheme()
  const colour = gender === undefined ? null : genderColour(profileOf(language), gender)
  return (
    <View testID="gender-box" style={{ alignSelf: 'flex-start', alignItems: 'center', ...(small ? { minWidth: spacing['3xl'] * 2 } : {}), paddingHorizontal: small ? spacing.md : spacing.xl, paddingVertical: small ? spacing.xs : spacing.md, borderRadius: radius.md, borderWidth: 2, borderColor: colour === null ? colors.border : colors[colour] }}>
      <Text style={{ color: colors.foreground, fontSize: small ? typography.size.md : typography.size.xl, fontWeight: typography.weight.bold }}>{article}</Text>
    </View>
  )
}
