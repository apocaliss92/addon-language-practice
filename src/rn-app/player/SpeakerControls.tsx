import { useEffect, useState } from 'react'
import { Text, View } from 'react-native'
import type { SpeakStatus } from '@dominevo/viewer-kit'
import { Button } from '../kit.js'
import { Notice } from '../path/Notice.js'
import { useTheme } from '../theme.js'
import { useAppT } from '../use-t.js'
import { useVoice } from '../voice.js'

type Playing = 'idle' | 'normal' | 'slow'

/** Why the phone did not read the sentence, as a line the learner can act on; null when it did, or the learner stopped it. */
function problemOf(status: SpeakStatus): 'busy' | 'error' | null {
  return status === 'busy' || status === 'error' ? status : null
}

/**
 * The phone's own voice reads `text`: a play button and a slower one. While it reads, the same button stops it.
 * A busy phone (a call, a live view with sound) and a failure say so in words; neither is the learner's mistake.
 */
export function SpeakerControls({ text, testID }: { readonly text: string; readonly testID: string }): React.JSX.Element {
  const t = useAppT()
  const { spacing } = useTheme()
  const voice = useVoice()
  const [playing, setPlaying] = useState<Playing>('idle')
  const [problem, setProblem] = useState<'busy' | 'error' | null>(null)
  // Leaving the exercise stops the voice.
  useEffect(() => voice.stopSpeaking, [voice.stopSpeaking])

  const play = (slow: boolean): void => {
    const mine: Playing = slow ? 'slow' : 'normal'
    if (playing === mine) {
      voice.stopSpeaking()
      return
    }
    setProblem(null)
    setPlaying(mine)
    voice.speak(text, { place: `${testID}.${mine}`, slow }).then((status) => {
      setPlaying((now) => (now === mine ? 'idle' : now))
      setProblem(problemOf(status))
    })
  }

  return (
    <View style={{ gap: spacing.lg }}>
      <View style={{ flexDirection: 'row', gap: spacing.lg }}>
        <Button label={playing === 'normal' ? t('voice.listen.stop') : t('voice.listen.play')} size="lg" grow onPress={() => play(false)} testID={`${testID}-play`} />
        <Button label={playing === 'slow' ? t('voice.listen.stop') : t('voice.listen.slower')} kind="secondary" size="lg" grow onPress={() => play(true)} testID={`${testID}-slow`} />
      </View>
      {problem === null ? null : <Notice icon="volume-x" text={t(`voice.listen.${problem}`)} testID={`${testID}-problem`} />}
    </View>
  )
}

/** The sentence after the answer: the exercise hides it until then. */
export function SaidText({ text }: { readonly text: string }): React.JSX.Element {
  const t = useAppT()
  const { colors, spacing, typography } = useTheme()
  return (
    <View style={{ gap: spacing.sm }}>
      <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.md }}>{t('voice.listen.said')}</Text>
      <Text style={{ color: colors.foreground, fontSize: typography.size.xl, fontWeight: typography.weight.medium }}>{text}</Text>
    </View>
  )
}
