import { useState } from 'react'
import { View } from 'react-native'
import { EmptyState, KitScreenScroll, ScreenToolbar, SelectRow, Section, useKitTheme } from '@dominevo/viewer-kit'
import { LANGUAGES, TOPICS, type Exercise, type Language, type Topic } from '../shared/content-schema.js'
import { ExercisePlayer } from './ExercisePlayer.js'
import { pairLabel } from './LearnSection.js'
import { percent } from './model/format.js'
import { usePractice } from './practice.js'
import { usePushedScreen } from './pushed-screen.js'
import { ActionButton, Note } from './ui.js'
import { useAppT } from './use-t.js'

type Extra =
  | { readonly kind: 'idle' }
  | { readonly kind: 'busy' }
  | { readonly kind: 'refused'; readonly reason: 'no-model' | 'failed' | 'unreadable' | 'empty' }
  | { readonly kind: 'play'; readonly exercises: readonly Exercise[] }
  | { readonly kind: 'done'; readonly score: number | null }

const isLanguage = (value: string): value is Language => LANGUAGES.some((language) => language === value)

/** More: the optional AI extra lesson (through the hub's language model, off with the reason when there is none), the language and the sync state. */
export function MoreSection(): React.JSX.Element {
  const t = useAppT()
  const { spacing } = useKitTheme()
  const practice = usePractice()
  const { api, pair, pairs, progress, syncPending, saveFailed } = practice
  const [topic, setTopic] = useState<Topic>('personal')
  const [extra, setExtra] = useState<Extra>({ kind: 'idle' })
  // The extra lesson and its result are pushed screens: no section bar, and Back returns to the list.
  usePushedScreen(extra.kind === 'play' || extra.kind === 'done', () => setExtra({ kind: 'idle' }))

  if (!practice.ready) return <EmptyState icon="settings" title={t('common.loading')} />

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
    return (
      <ExercisePlayer
        title={t('more.extraTitle')}
        exercises={extra.exercises}
        language={isLanguage(to) ? to : 'en'}
        onExit={() => setExtra({ kind: 'idle' })}
        onFinish={(summary) => setExtra({ kind: 'done', score: summary.score })}
      />
    )
  }
  if (extra.kind === 'done') {
    return <EmptyState icon="check" title={t('more.extraDone')} body={extra.score === null ? t('more.extraNoScore') : t('more.extraScore', { score: percent(extra.score) })} action={{ label: t('common.continue'), onPress: () => setExtra({ kind: 'idle' }) }} />
  }

  const reason = !ready ? t('more.extraNeedsLevel') : extra.kind === 'refused' ? t(`more.refused.${extra.reason}`) : null

  return (
    <View style={{ flex: 1 }}>
      <ScreenToolbar title={t('more.title')} />
      <KitScreenScroll contentContainerStyle={{ padding: spacing.xl, gap: spacing.xl }}>
        <Section title={t('more.extraSection')}>
          <SelectRow label={t('more.topic')} options={TOPICS.map((value) => ({ value, label: t(`topic.${value}`) }))} value={topic} onChange={setTopic} last />
        </Section>
        <ActionButton label={extra.kind === 'busy' ? t('more.creating') : t('more.create')} disabled={!ready || extra.kind === 'busy'} onPress={create} />
        <Note>{reason ?? t('more.extraHint')}</Note>

        {pairs.length > 1 && pair !== null ? (
          <Section title={t('more.languageSection')}>
            <SelectRow label={t('learn.language')} options={pairs.map((p) => ({ value: p, label: pairLabel(p, t) }))} value={pair} onChange={practice.choosePair} last />
          </Section>
        ) : null}

        <Section title={t('more.syncSection')}>
          <View style={{ padding: spacing.xl }}>
            <Note>{saveFailed ? t('more.notSaved') : syncPending ? t('more.syncPending') : t('more.synced')}</Note>
          </View>
        </Section>
        <Note>{t('more.gaps')}</Note>
      </KitScreenScroll>
    </View>
  )
}
