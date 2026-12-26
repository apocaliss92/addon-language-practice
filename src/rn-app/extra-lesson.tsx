import { useVoice } from './voice.js'
import { useState, type ReactElement } from 'react'
import { View } from 'react-native'
import { EmptyState, Icon, SelectRow, Section } from '@dominevo/viewer-kit'
import { Button, Row } from './kit.js'
import { AI_FEATURES_ENABLED } from '../shared/ai-features.js'
import { LANGUAGES, TOPICS, type Exercise, type Language, type Topic } from '../shared/content-schema.js'
import { ExercisePlayer } from './player/ExercisePlayer.js'
import { pairLabel } from './pair-label.js'
import { percent } from './model/format.js'
import { usePractice } from './practice.js'
import { usePushedScreen } from './pushed-screen.js'
import { useTheme } from './theme.js'
import { Note } from './ui.js'
import { useAppT } from './use-t.js'

type Extra =
  | { readonly kind: 'idle' }
  | { readonly kind: 'busy' }
  | { readonly kind: 'refused'; readonly reason: 'no-model' | 'failed' | 'unreadable' | 'empty' }
  | { readonly kind: 'play'; readonly exercises: readonly Exercise[] }
  | { readonly kind: 'done'; readonly score: number | null }

const isLanguage = (value: string): value is Language => LANGUAGES.some((language) => language === value)

export interface ExtraLesson {
  /** A full screen that replaces the settings while the extra lesson is played or just finished; null otherwise. */
  readonly screen: ReactElement | null
  /** The language, the extra lesson and the sync state as sections of the settings screen. */
  readonly sections: ReactElement
}

/**
 * What the old "More" section held, now part of Settings: the optional AI extra lesson (through the hub's
 * language model, off with the reason when there is none; hidden while `AI_FEATURES_ENABLED` is off), the
 * language and the sync state.
 */
export function useExtraLesson(): ExtraLesson {
  const t = useAppT()
  const { spacing, colors, typography } = useTheme()
  const practice = usePractice()
  const voice = useVoice()
  const { api, pair, pairs, progress, syncPending, saveFailed } = practice
  const [topic, setTopic] = useState<Topic>('personal')
  const [extra, setExtra] = useState<Extra>({ kind: 'idle' })
  // The extra lesson and its result are pushed screens: no section bar, and Back returns to the settings.
  usePushedScreen(extra.kind === 'play' || extra.kind === 'done', () => setExtra({ kind: 'idle' }))

  const [from = '', to = ''] = (pair ?? '').split('-')
  const level = progress?.level ?? null
  const ready = isLanguage(from) && isLanguage(to) && level !== null

  const create = (): void => {
    if (!isLanguage(from) || !isLanguage(to) || level === null) return
    setExtra({ kind: 'busy' })
    api.extraLesson({ from, to, level, topic }).then(
      (answer) => setExtra(answer.ok ? { kind: 'play', exercises: answer.exercises } : { kind: 'refused', reason: answer.reason }),
      () => setExtra({ kind: 'refused', reason: 'failed' }),
    )
  }

  if (extra.kind === 'play') {
    // The exercises are chosen by what the phone can do: wait for its answer, as the other lesson openers do.
    if (!voice.settled) return { screen: <EmptyState icon="book-open" title={t('common.loading')} />, sections: <View /> }
    const screen = (
      <ExercisePlayer
        title={t('more.extraTitle')}
        exercises={extra.exercises}
        language={isLanguage(to) ? to : 'en'}
        caps={voice.caps}
        onExit={() => setExtra({ kind: 'idle' })}
        onFinish={(summary) => setExtra({ kind: 'done', score: summary.score })}
      />
    )
    return { screen, sections: <View /> }
  }
  if (extra.kind === 'done') {
    const screen = <EmptyState icon="check" title={t('more.extraDone')} body={extra.score === null ? t('more.extraNoScore') : t('more.extraScore', { score: percent(extra.score) })} action={{ label: t('common.continue'), onPress: () => setExtra({ kind: 'idle' }) }} />
    return { screen, sections: <View /> }
  }

  const reason = !ready ? t('more.extraNeedsLevel') : extra.kind === 'refused' ? t(`more.refused.${extra.reason}`) : null
  const sections = (
    <View style={{ gap: spacing.xl }}>
      {AI_FEATURES_ENABLED ? (
        <>
          <Section title={t('more.extraSection')}>
            <SelectRow label={t('more.topic')} options={TOPICS.map((value) => ({ value, label: t(`topic.${value}`) }))} value={topic} onChange={setTopic} last />
          </Section>
          <Button label={extra.kind === 'busy' ? t('more.creating') : t('more.create')} disabled={!ready || extra.kind === 'busy'} onPress={create} />
          <Note>{reason ?? t('more.extraHint')}</Note>
        </>
      ) : null}

      {pairs.length > 1 && pair !== null ? (
        <Section title={t('more.languageSection')}>
          {/* A list, not a pop-up: a pop-up opens over the section below it and hides its heading. */}
          {pairs.map((p, i) => (
            <Row
              key={p}
              label={pairLabel(p, t)}
              right={p === pair ? <Icon name="check" size={typography.size.xl} color={colors.primaryFill} /> : undefined}
              onPress={() => practice.choosePair(p)}
              last={i === pairs.length - 1}
              testID={`pair-${p}`}
            />
          ))}
        </Section>
      ) : null}

      <Section title={t('more.syncSection')}>
        <View style={{ padding: spacing.xl }}>
          <Note>{saveFailed ? t('more.notSaved') : syncPending ? t('more.syncPending') : t('more.synced')}</Note>
        </View>
      </Section>
    </View>
  )
  return { screen: null, sections }
}
