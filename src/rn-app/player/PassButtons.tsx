import { View } from 'react-native'
import { Button } from '../kit.js'
import { useTheme } from '../theme.js'
import { useAppT } from '../use-t.js'

export interface PassActions {
  readonly onNext: () => void
  /** Null when the exercise before was answered (or there is none): an answer is not taken back. */
  readonly onBack: (() => void) | null
}

/** Under the Check button of a lesson already done: on without answering, and back to what was just passed over. */
export function PassButtons({ onNext, onBack }: PassActions): React.JSX.Element {
  const t = useAppT()
  const { spacing } = useTheme()
  return (
    <View style={{ flexDirection: 'row', gap: spacing.lg }}>
      {onBack === null ? null : (
        <View style={{ flex: 1 }}>
          <Button label={t('player.back')} kind="secondary" size="lg" onPress={onBack} testID="pass-back" />
        </View>
      )}
      <View style={{ flex: 1 }}>
        <Button label={t('player.next')} kind="secondary" size="lg" onPress={onNext} testID="pass-next" />
      </View>
    </View>
  )
}
