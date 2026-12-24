import { Text, View } from 'react-native'
import type { Exercise, Item, Language } from '../../shared/content-schema.js'
import { isNoun } from '../../shared/content/item.js'
import { formKindOf } from '../../shared/forms/form-cards.js'
import { profileOf, shownTerm } from '../../shared/languages/index.js'
import { GenderBox } from '../review/GenderBox.js'
import { useTheme } from '../theme.js'
import type { ItemLookup } from '../model/voice/listen-text.js'

/** The noun whose plural an exercise asks, or null: another exercise, or a noun this phone does not hold. */
export function pluralNounOf(exercise: Exercise, itemOf: ItemLookup): Extract<Item, { readonly pos: 'noun' }> | null {
  if (formKindOf(exercise.id) !== 'plural') return null
  const item = itemOf(exercise.items[0] ?? '')
  return item !== undefined && isNoun(item) ? item : null
}

/** The question of a plural: the noun in the box of its gender, then the plural's article and the gap. The text is the prompt's own. */
export function PluralPrompt({ prompt, noun, language }: { readonly prompt: string; readonly noun: Extract<Item, { readonly pos: 'noun' }>; readonly language: Language }): React.JSX.Element {
  const { colors, spacing, typography } = useTheme()
  const shown = shownTerm(profileOf(language), noun)
  return (
    <View accessible accessibilityLabel={prompt} style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.xl }}>
      <GenderBox article={shown} gender={noun.gender} language={language} />
      <Text style={{ color: colors.foreground, fontSize: typography.size.xxl, fontWeight: typography.weight.bold }}>{prompt.slice(shown.length).replace(/^, /, '')}</Text>
    </View>
  )
}
