import { View } from 'react-native'
import { Button } from '../kit.js'
import { Notice } from '../path/Notice.js'
import { useTheme } from '../theme.js'
import { useAppT } from '../use-t.js'

export interface StoryListenBarProps {
  readonly playing: 'normal' | 'slow' | null
  readonly problem: 'busy' | 'error' | null
  readonly width: number
  readonly onPress: (slow: boolean) => void
}

/** The phone reads the chapter: play and slower, above the text, so stopping is always at hand. The button that plays is the one that stops. */
export function StoryListenBar({ playing, problem, width, onPress }: StoryListenBarProps): React.JSX.Element {
  const t = useAppT()
  const { colors, spacing } = useTheme()
  return (
    <View style={{ paddingHorizontal: spacing.xl, paddingVertical: spacing.lg, borderBottomWidth: 1, borderColor: colors.border }}>
      <View style={{ width: '100%', maxWidth: width, alignSelf: 'center', gap: spacing.lg }}>
        <View style={{ flexDirection: 'row', gap: spacing.lg }}>
          <Button label={t(playing === 'normal' ? 'stories.stop' : 'stories.listen')} grow onPress={() => onPress(false)} testID="story-play" />
          <Button label={t(playing === 'slow' ? 'stories.stop' : 'stories.slower')} kind="secondary" grow onPress={() => onPress(true)} testID="story-slow" />
        </View>
        {problem === null ? null : <Notice icon="volume-x" text={t(`voice.listen.${problem}`)} testID="story-problem" />}
      </View>
    </View>
  )
}
