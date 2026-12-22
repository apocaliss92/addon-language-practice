import { View } from 'react-native'
import { OptionRow } from '@dominevo/viewer-kit'
import { useTheme } from '../theme.js'

export interface PickBodyProps {
  readonly options: readonly string[]
  /** Indices into `options`, in the order they are shown. */
  readonly order: readonly number[]
  readonly picked: number | null
  /** After the check: the right index. Null while the learner is still choosing. */
  readonly answer: number | null
  readonly onPick: (index: number) => void
}

/** Options to pick one from: the kit's radio rows, which say right or wrong with a shape and a word, not colour alone. */
export function PickBody({ options, order, picked, answer, onPick }: PickBodyProps): React.JSX.Element {
  const { spacing } = useTheme()
  const locked = answer !== null
  const stateOf = (i: number): 'idle' | 'chosen' | 'right' | 'wrong' => {
    if (!locked) return picked === i ? 'chosen' : 'idle'
    if (i === answer) return 'right'
    return picked === i ? 'wrong' : 'idle'
  }
  return (
    <View accessibilityRole="radiogroup" style={{ gap: spacing.lg }}>
      {order.map((i) => (
        <OptionRow key={`${i}-${options[i]}`} label={options[i] ?? ''} state={stateOf(i)} disabled={locked} onPress={() => onPick(i)} />
      ))}
    </View>
  )
}
