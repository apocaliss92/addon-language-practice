import { View } from 'react-native'
import { useTheme } from '../theme.js'
import { WordChip } from '../ui.js'

export interface ReorderBodyProps {
  readonly words: readonly string[]
  /** Indices into `words`, in the order tapped. */
  readonly built: readonly number[]
  readonly locked: boolean
  readonly onChange: (built: readonly number[]) => void
}

/** The answer line on top (tap a word to take it back), the word bank below (a used word is left as a ghost). */
export function ReorderBody({ words, built, locked, onChange }: ReorderBodyProps): React.JSX.Element {
  const { colors, spacing } = useTheme()
  return (
    <View style={{ gap: spacing.xl }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, minHeight: spacing['3xl'] + spacing['2xl'], borderBottomWidth: 1, borderBottomColor: colors.border, paddingBottom: spacing.md }}>
        {built.map((wordIndex, slot) => (
          <WordChip key={`${slot}-${wordIndex}`} label={words[wordIndex] ?? ''} disabled={locked} onPress={() => onChange(built.filter((_, s) => s !== slot))} />
        ))}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md }}>
        {words.map((word, i) => (
          <WordChip key={`${word}-${i}`} label={word} ghost={built.includes(i)} disabled={locked} onPress={() => onChange([...built, i])} />
        ))}
      </View>
    </View>
  )
}
