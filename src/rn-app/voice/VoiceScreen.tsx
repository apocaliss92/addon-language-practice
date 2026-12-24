import { Text, View } from 'react-native'
import { Icon, KitScreenScroll, ScreenToolbar, Section } from '@dominevo/viewer-kit'
import { Button, Row } from '../kit.js'
import type { ListenState, SpeakState } from '../model/voice/status.js'
import { voiceSummaryOf } from '../model/voice/summary.js'
import { Notice } from '../path/Notice.js'
import { StateDisc } from '../path/StateDisc.js'
import { usePushedScreen } from '../pushed-screen.js'
import { useTheme } from '../theme.js'
import { useAppT } from '../use-t.js'
import { useVoice } from '../voice.js'
import { useLearnedLanguage, voiceWordsOf } from '../voice-texts.js'
import { ReadySteps } from './ReadySteps.js'
import { VoiceList } from './VoiceList.js'

const SPEAK_STATE: Readonly<Record<SpeakState, string>> = { unknown: 'checking', ready: 'ready', 'no-voice': 'install', unsupported: 'unsupported' }
const LISTEN_STATE: Readonly<Record<ListenState, string>> = { unknown: 'checking', ready: 'ready', 'not-ready': 'not-ready', 'no-language': 'no-language', unsupported: 'unsupported', denied: 'denied' }

/** Left of a skill: a green check when the phone can do it, else an outlined disc with a hint of what is missing. */
function SkillDisc({ ready, icon, label }: { readonly ready: boolean; readonly icon: string; readonly label: string }): React.JSX.Element {
  const { colors, radius, typography } = useTheme()
  if (ready) return <StateDisc number={0} state={{ kind: 'done' }} label={label} />
  return (
    <View accessibilityLabel={label} style={{ width: 44, height: 44, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={icon} size={typography.size.xl} color={colors.foregroundMuted} />
    </View>
  )
}

/**
 * What the phone's voice and ears can do for the language of the course, and what to do about it: the steps to install a
 * missing voice (they are written, the phone does the work), a button that asks the phone again, and the way to the
 * microphone's setting when it was refused.
 */
export function VoiceScreen({ onBack }: { readonly onBack: () => void }): React.JSX.Element {
  const t = useAppT()
  const { spacing, colors, typography } = useTheme()
  const voice = useVoice()
  const language = useLearnedLanguage()
  const words = voiceWordsOf(t, language)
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
          <Row
            leading={<SkillDisc ready={voice.status.speak === 'ready'} icon={voice.status.speak === 'no-voice' ? 'download' : 'volume-x'} label={t('voice.skill.listen')} />}
            label={t('voice.skill.listen')}
            description={t(`voice.state.${SPEAK_STATE[voice.status.speak]}`)}
            testID="voice-listen"
          />
          <Row
            leading={<SkillDisc ready={voice.status.listen === 'ready'} icon={voice.status.listen === 'denied' ? 'mic-off' : 'mic'} label={t('voice.skill.speak')} />}
            label={t('voice.skill.speak')}
            description={t(`voice.state.${LISTEN_STATE[voice.status.listen]}`, words)}
            last
            testID="voice-speak"
          />
        </Section>
        {language !== null && voice.caps.speak ? <VoiceList language={language} /> : null}
        {voice.status.speak === 'no-voice' ? (
          <Section title={t('voice.steps.title')}>
            {steps.map((step, i) => (
              <Row
                key={step.n}
                leading={<StateDisc number={step.n} state={{ kind: 'ring', fraction: 0, current: false }} label={String(step.n)} />}
                label={step.label}
                {...(step.hint === undefined ? {} : { description: step.hint })}
                last={i === steps.length - 1}
              />
            ))}
          </Section>
        ) : null}
        {voice.status.listen === 'not-ready' ? <ReadySteps words={words} /> : null}
        {voice.status.listen === 'denied' ? (
          <View style={{ gap: spacing.lg }}>
            <Notice icon="mic-off" text={t('voice.body.denied')} />
            <Button label={t('voice.permission.open')} kind="secondary" onPress={() => void voice.openPermissionSettings()} testID="voice-open-settings" />
          </View>
        ) : null}
        <Button label={voice.status.speak === 'no-voice' ? t('voice.recheckDone') : t('voice.recheck')} kind={summary === 'ready' ? 'secondary' : 'primary'} onPress={voice.recheck} testID="voice-recheck" />
      </KitScreenScroll>
    </View>
  )
}
