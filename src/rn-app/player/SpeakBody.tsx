import { useEffect, useRef, useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { Icon } from '@dominevo/viewer-kit'
import { Button } from '../kit.js'
import { createListenGuard } from '../model/voice/listen-guard.js'
import type { Language } from '../../shared/content-schema.js'
import { profileOf } from '../../shared/languages/index.js'
import { listenOutcomeOf, type AgainReason, type ListenOutcome } from '../model/voice/outcome.js'
import type { Compared } from '../model/voice/spoken.js'
import { Notice } from '../path/Notice.js'
import { useTheme } from '../theme.js'
import { useAppT } from '../use-t.js'
import { useVoice } from '../voice.js'
import { useLearnedLanguage, voiceWordsOf } from '../voice-texts.js'
import { ReadySteps } from '../voice/ReadySteps.js'
import { SpeakerControls } from './SpeakerControls.js'

export interface SpeakBodyProps {
  /** The exercise asked: what the phone heard for another one is never used here. */
  readonly exerciseId: string
  /** The phrase the learner is asked to say. */
  readonly phrase: string
  /** The language of the phrase: the way its spellings are compared. */
  readonly language: Language
  /** The phone has listened and understood this much; the exercise is answered with it. */
  readonly onHeard: (complete: boolean) => void
  /** The learner accepts a partly understood try and goes on. */
  readonly onAccept: () => void
  readonly locked: boolean
}

type Turn = { readonly kind: 'idle' } | { readonly kind: 'listening' } | { readonly kind: 'done'; readonly compared: Compared } | { readonly kind: 'problem'; readonly outcome: ListenOutcome }

/** One word of the phrase with what the phone made of it: a shape and a word say it, the colour only adds to them. */
function WordMark({ word, understood, onReplay }: { readonly word: string; readonly understood: boolean; readonly onReplay: () => void }): React.JSX.Element {
  const { colors, spacing, typography } = useTheme()
  const tone = understood ? colors.success : colors.warning
  // A word the phone did not catch can be heard on its own.
  return (
    <Pressable accessibilityRole={understood ? 'text' : 'button'} accessibilityLabel={word} disabled={understood} onPress={onReplay} style={{ alignItems: 'center', gap: spacing.xs }}>
      <Text style={{ color: colors.foreground, fontSize: typography.size.xl, fontWeight: typography.weight.medium }}>{word}</Text>
      <View style={{ height: 3, alignSelf: 'stretch', backgroundColor: tone }} />
      <Icon name={understood ? 'check' : 'circle-question-mark'} size={typography.size.md} color={tone} />
    </Pressable>
  )
}

/**
 * A pronunciation: the phone reads the phrase, the learner taps the microphone (the permission is asked then, never on
 * opening the screen), the phone listens once and marks the words it understood. A try that heard nothing, a busy phone
 * or an error says what happened and offers another try; none of them is an answer.
 */
export function SpeakBody({ exerciseId, phrase, language, onHeard, onAccept, locked }: SpeakBodyProps): React.JSX.Element {
  const t = useAppT()
  const { colors, spacing, typography, radius } = useTheme()
  const voice = useVoice()
  const words = voiceWordsOf(t, useLearnedLanguage())
  const [turn, setTurn] = useState<Turn>({ kind: 'idle' })
  const spelling = profileOf(language)

  // A try that outlives its exercise (skip, back) must not answer another one: leaving cancels the microphone and drops the result.
  const guard = useRef(createListenGuard())
  const { cancelListening } = voice
  useEffect(() => {
    const current = guard.current
    current.open(exerciseId)
    return () => {
      if (current.close()) cancelListening()
    }
  }, [exerciseId, cancelListening])

  // The phone says it cannot listen now, before a try or as the answer to one: the exercise stays, with what to turn on.
  const { listen: ears } = voice.status
  const notReady = turn.kind === 'problem' ? turn.outcome.kind === 'not-ready' : turn.kind === 'idle' && ears === 'not-ready'
  // Asked again when the app comes back from the settings: a phone made ready takes the explanation away.
  useEffect(() => {
    if (ears === 'ready') setTurn((now) => (now.kind === 'problem' && now.outcome.kind === 'not-ready' ? { kind: 'idle' } : now))
  }, [ears])

  const listen = (): void => {
    setTurn({ kind: 'listening' })
    voice.stopSpeaking()
    const ticket = guard.current.begin()
    voice.listen([phrase]).then((result) => {
      if (!guard.current.take(ticket)) return
      const outcome = listenOutcomeOf(result, phrase, spelling)
      if (outcome.kind === 'compared') {
        setTurn({ kind: 'done', compared: outcome })
        onHeard(outcome.complete)
      } else setTurn({ kind: 'problem', outcome })
    })
  }

  const micLabel = turn.kind === 'problem' || notReady ? t('voice.speak.retry') : t('voice.speak.start')
  const againText = (reason: AgainReason): string => t(`voice.again.${reason}`)

  return (
    <View style={{ gap: spacing.xl }}>
      <SpeakerControls text={phrase} testID="speak" />
      {!notReady && (turn.kind === 'idle' || turn.kind === 'problem') ? <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.md }}>{t('voice.speak.hint')}</Text> : null}

      {turn.kind === 'listening' ? (
        <View style={{ alignItems: 'center', gap: spacing.lg, padding: spacing.xl, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.warning, backgroundColor: colors.surface }}>
          <Icon name="audio-lines" size={typography.size.xxl} color={colors.warning} />
          <Text style={{ color: colors.foreground, fontSize: typography.size.lg, fontWeight: typography.weight.medium }}>{t('voice.speak.listening')}</Text>
          <Button label={t('voice.speak.cancel')} kind="secondary" onPress={voice.cancelListening} testID="speak-cancel" />
        </View>
      ) : null}

      {notReady ? (
        <View style={{ gap: spacing.lg }}>
          <Notice icon="mic-off" text={t('voice.notReady.body', words)} testID="speak-not-ready" />
          <ReadySteps words={words} />
        </View>
      ) : null}
      {turn.kind === 'problem' && turn.outcome.kind === 'again' ? <Notice icon="info" text={againText(turn.outcome.reason)} testID="speak-again" /> : null}
      {turn.kind === 'problem' && turn.outcome.kind === 'permission' ? (
        <View style={{ gap: spacing.lg }}>
          <Notice icon="mic-off" text={t('voice.permission.body')} testID="speak-permission" />
          <Button label={t('voice.permission.open')} kind="secondary" onPress={() => void voice.openPermissionSettings()} testID="speak-open-settings" />
        </View>
      ) : null}
      {turn.kind === 'problem' && turn.outcome.kind === 'unavailable' ? <Notice icon="mic-off" text={t('voice.speak.unavailable', words)} testID="speak-unavailable" /> : null}

      {turn.kind === 'done' ? (
        <View style={{ gap: spacing.xl }}>
          <Text style={{ color: colors.foreground, fontSize: typography.size.lg, fontWeight: typography.weight.medium }}>{t('voice.speak.heard', { understood: turn.compared.understood, total: turn.compared.words.length })}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.lg }}>
            {turn.compared.words.map((w, i) => (
              <WordMark key={`${i}-${w.word}`} word={w.word} understood={w.understood} onReplay={() => void voice.speak(w.word, { place: 'speak.word' })} />
            ))}
          </View>
          <View style={{ flexDirection: 'row', gap: spacing.xl }}>
            <Legend icon="check" tone={colors.success} label={t('voice.speak.understood')} />
            <Legend icon="circle-question-mark" tone={colors.warning} label={t('voice.speak.notUnderstood')} />
          </View>
          {turn.compared.complete ? null : (
            <>
              <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.md }}>{t('voice.speak.replay')}</Text>
              <Notice icon="info" text={turn.compared.surplus ? t('voice.speak.surplus') : t('voice.speak.noise')} testID={turn.compared.surplus ? 'speak-surplus' : 'speak-noise'} />
            </>
          )}
        </View>
      ) : null}

      {locked || turn.kind === 'listening' ? null : (
        <View style={{ gap: spacing.lg }}>
          {turn.kind === 'done' ? (
            turn.compared.complete ? null : (
              <>
                <Button label={t('voice.speak.retry')} kind="secondary" size="lg" onPress={listen} testID="speak-retry" />
                <Button label={t('voice.speak.accept')} size="lg" onPress={onAccept} testID="speak-accept" />
              </>
            )
          ) : turn.kind === 'problem' && turn.outcome.kind === 'unavailable' ? null : (
            <Pressable accessibilityRole="button" accessibilityLabel={micLabel} onPress={listen} testID="speak-mic" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.xl, borderRadius: radius.xl, backgroundColor: colors.primaryFill }}>
              <Icon name="mic" size={typography.size.xl} color={colors.primaryOn} />
              <Text style={{ color: colors.primaryOn, fontSize: typography.size.lg, fontWeight: typography.weight.bold }}>{micLabel}</Text>
            </Pressable>
          )}
        </View>
      )}
    </View>
  )
}

function Legend({ icon, tone, label }: { readonly icon: string; readonly tone: string; readonly label: string }): React.JSX.Element {
  const { colors, spacing, typography } = useTheme()
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
      <Icon name={icon} size={typography.size.md} color={tone} />
      <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.md }}>{label}</Text>
    </View>
  )
}
