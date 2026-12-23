import { Text, View } from 'react-native'
import { KitScreenScroll, ScreenToolbar, Section } from '@dominevo/viewer-kit'
import { Button, Row } from '../kit.js'
import type { ListenState, SpeakState } from '../model/voice/status.js'
import { voiceSummaryOf } from '../model/voice/summary.js'
import { Notice } from '../path/Notice.js'
import { usePushedScreen } from '../pushed-screen.js'
import { useTheme } from '../theme.js'
import { useAppT } from '../use-t.js'
import { useVoice } from '../voice.js'
import { useLearnedLanguage, voiceWordsOf } from '../voice-texts.js'

const SPEAK_STATE: Readonly<Record<SpeakState, string>> = { unknown: 'checking', ready: 'ready', 'no-voice': 'install', unsupported: 'unsupported' }
const LISTEN_STATE: Readonly<Record<ListenState, string>> = { unknown: 'checking', ready: 'ready', 'no-language': 'no-language', unsupported: 'unsupported', denied: 'denied' }

/**
 * What the phone's voice and ears can do for the language of the course, and what to do about it: the steps to install a
 * missing voice (they are written, the phone does the work), a button that asks the phone again, and the way to the
 * microphone's setting when it was refused.
 */
export function VoiceScreen({ onBack }: { readonly onBack: () => void }): React.JSX.Element {
  const t = useAppT()
  const { spacing, colors, typography } = useTheme()
  const voice = useVoice()
  const words = voiceWordsOf(t, useLearnedLanguage())
  const summary = voiceSummaryOf(voice.status)
  usePushedScreen(true, onBack)
  const steps = [
    { n: 1, label: t('voice.step1') },
    { n: 2, label: t('voice.step2'), hint: t('voice.step2Hint') },
    { n: 3, label: t('voice.step3', words), hint: t('voice.step3Hint') },
  ]
  return (
    <View style={{ flex: 1 }}>
      <ScreenToolbar title={t('voice.row.title', words)} onBack={onBack} />
      <KitScreenScroll contentContainerStyle={{ padding: spacing.xl, gap: spacing.xl }}>
        <View style={{ gap: spacing.md }}>
          <Text style={{ color: colors.foreground, fontSize: typography.size.xxl, fontWeight: typography.weight.bold }}>{t(`voice.head.${summary}`, words)}</Text>
          <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.lg }}>{t(`voice.body.${summary}`, words)}</Text>
        </View>
        <Section>
          <Row icon="volume-2" label={t('voice.skill.listen')} value={t(`voice.state.${SPEAK_STATE[voice.status.speak]}`)} testID="voice-listen" />
          <Row icon="mic" label={t('voice.skill.speak')} value={t(`voice.state.${LISTEN_STATE[voice.status.listen]}`, words)} last testID="voice-speak" />
        </Section>
        {voice.status.speak === 'no-voice' ? (
          <Section title={t('voice.steps.title')}>
            {steps.map((step, i) => (
              <Row key={step.n} label={`${step.n}. ${step.label}`} {...(step.hint === undefined ? {} : { description: step.hint })} last={i === steps.length - 1} />
            ))}
          </Section>
        ) : null}
        {voice.status.listen === 'denied' ? (
          <View style={{ gap: spacing.lg }}>
            <Notice icon="mic-off" text={t('voice.body.denied')} />
            <Button label={t('voice.permission.open')} kind="secondary" onPress={() => void voice.openPermissionSettings()} testID="voice-open-settings" />
          </View>
        ) : null}
        {summary === 'no-speech' ? <Notice icon="volume-x" text={t('voice.body.no-speech')} /> : null}
        <Button label={voice.status.speak === 'no-voice' ? t('voice.recheckDone') : t('voice.recheck')} kind={summary === 'ready' ? 'secondary' : 'primary'} onPress={voice.recheck} testID="voice-recheck" />
      </KitScreenScroll>
    </View>
  )
}
