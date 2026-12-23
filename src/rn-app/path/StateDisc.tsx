import { Text, View } from 'react-native'
import { Icon } from '@dominevo/viewer-kit'
import { ProgressRing } from '../kit.js'
import { useTheme } from '../theme.js'

const DISC = 44
const RING_STROKE = 3

export type DiscState = { readonly kind: 'done' } | { readonly kind: 'ring'; readonly fraction: number; readonly current: boolean }

/**
 * What stands left of a unit or lesson: a green disc with a check when it is done, otherwise its number inside a ring that
 * fills as exercises are done. The number and the words beside it carry the state; colour only repeats it.
 */
export function StateDisc({ number, state, label }: { readonly number: number; readonly state: DiscState; readonly label: string }): React.JSX.Element {
  const { colors, typography, radius } = useTheme()
  if (state.kind === 'done') {
    return (
      <View accessibilityLabel={label} style={{ width: DISC, height: DISC, borderRadius: radius.pill, backgroundColor: colors.success, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="check" size={typography.size.xl} color={colors.successOn} />
      </View>
    )
  }
  return (
    <ProgressRing value={state.fraction} size={DISC} strokeWidth={RING_STROKE} label={label}>
      <Text style={{ color: state.current ? colors.primaryFill : colors.foregroundMuted, fontSize: typography.size.lg, fontWeight: typography.weight.medium }}>{number}</Text>
    </ProgressRing>
  )
}
