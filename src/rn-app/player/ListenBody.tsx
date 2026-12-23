import { Text, View } from 'react-native'
import { useTheme } from '../theme.js'
import { useAppT } from '../use-t.js'
import { SaidText, SpeakerControls } from './SpeakerControls.js'

/** What a listening or a dictation shows with its question: the phone's voice, and the sentence only once it is answered. */
export function ListenBody({ text, checked }: { readonly text: string; readonly checked: boolean }): React.JSX.Element {
  const t = useAppT()
  const { colors, spacing, typography } = useTheme()
  return (
    <View style={{ gap: spacing.lg }}>
      <SpeakerControls text={text} testID="listen" />
      {checked ? <SaidText text={text} /> : <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.md }}>{t('voice.listen.hidden')}</Text>}
    </View>
  )
}
