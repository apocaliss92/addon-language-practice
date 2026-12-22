import { View } from 'react-native'
import { useTheme } from '../theme.js'

const BAR_HEIGHT = 6
const FADED_TRACK = 0.3

/**
 * A thin progress bar: the filled part is a share of the track, 0..1. The word beside it says what the number is.
 * `onFill` draws it on a filled surface (the chosen level): the track is the fill colour, faded.
 */
export function Bar({ fraction, onFill = false, testID }: { readonly fraction: number; readonly onFill?: boolean; readonly testID?: string }): React.JSX.Element {
  const { colors, radius } = useTheme()
  const share = Math.max(0, Math.min(1, fraction))
  return (
    <View testID={testID} style={{ height: BAR_HEIGHT, borderRadius: radius.pill, overflow: 'hidden' }}>
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: onFill ? colors.primaryForeground : colors.border, opacity: onFill ? FADED_TRACK : 1 }} />
      <View style={{ width: `${share * 100}%`, height: BAR_HEIGHT, borderRadius: radius.pill, backgroundColor: onFill ? colors.primaryForeground : colors.primary }} />
    </View>
  )
}
