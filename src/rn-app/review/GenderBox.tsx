import { Text, View } from 'react-native'
import type { Gender, Language } from '../../shared/content-schema.js'
import { genderColour, genderShape, profileOf, type GenderShape } from '../../shared/languages/index.js'
import { useTheme } from '../theme.js'

/** The corners of each shape: a square box, a round (pill) one, and a tab, round on the left and square on the right. */
function cornersOf(shape: GenderShape | null, radius: { readonly sm: number; readonly md: number; readonly pill: number }): Record<string, number> {
  switch (shape) {
    case 'square':
      return { borderRadius: radius.sm }
    case 'round':
      return { borderRadius: radius.pill }
    case 'tab':
      return { borderTopLeftRadius: radius.pill, borderBottomLeftRadius: radius.pill, borderTopRightRadius: radius.sm, borderBottomRightRadius: radius.sm }
    case null:
      return { borderRadius: radius.md }
  }
}

/**
 * The article of a noun in a box whose border follows the GENDER (never the article's text), so a gender keeps one colour
 * across languages and lists, and whose OUTLINE follows it too (square, round, tab: `genderShape`), so the colour is never the only sign.
 * The gender is also written beside it where there is room (`CardStep`). A language with more than three classes, or a noun without a gender, gets a plain border.
 */
export function GenderBox({ article, gender, language, small = false }: { readonly article: string; readonly gender: Gender | undefined; readonly language: Language; readonly small?: boolean }): React.JSX.Element {
  const { colors, radius, spacing, typography } = useTheme()
  const profile = profileOf(language)
  const colour = gender === undefined ? null : genderColour(profile, gender)
  const shape = gender === undefined ? null : genderShape(profile, gender)
  return (
    <View testID="gender-box" style={{ alignSelf: 'flex-start', alignItems: 'center', ...(small ? { minWidth: spacing['3xl'] * 2 } : {}), paddingHorizontal: small ? spacing.md : spacing.xl, paddingVertical: small ? spacing.xs : spacing.md, ...cornersOf(shape, radius), borderWidth: 2, borderColor: colour === null ? colors.border : colors[colour] }}>
      <Text style={{ color: colors.foreground, fontSize: small ? typography.size.md : typography.size.xl, fontWeight: typography.weight.bold }}>{article}</Text>
    </View>
  )
}
