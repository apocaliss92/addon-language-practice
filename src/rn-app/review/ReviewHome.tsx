import { useState } from 'react'
import { Text, View } from 'react-native'
import { KitScreenScroll, ScreenToolbar, Section } from '@dominevo/viewer-kit'
import { Button, Row } from '../kit.js'
import type { Language } from '../../shared/content-schema.js'
import { mistakesOf } from '../model/review/errors.js'
import { idiomRows } from '../model/review/idiom-list.js'
import { cardTurns, exerciseTurns, modeStates, type TrainingMode } from '../model/review/training.js'
import { wordCatalog, wordCounts, wordRows } from '../model/review/words.js'
import type { Turn } from '../model/today/run.js'
import { plural } from '../plural.js'
import { usePractice } from '../practice.js'
import { useTheme } from '../theme.js'
import type { TodayData } from '../today/use-today.js'
import { useAppT } from '../use-t.js'
import { useReasonTexts } from '../voice-texts.js'
import { ModeCard } from './ModeCard.js'
import { useIdiomDecks } from './use-idiom-decks.js'

const ICONS: Readonly<Record<TrainingMode, string>> = { cards: 'layers', listening: 'headphones', writing: 'pencil', speaking: 'mic', sentences: 'text-cursor-input', forms: 'shapes' }

export interface ReviewHomeProps {
  readonly today: TodayData
  readonly onSession: (title: string, turns: readonly Turn[]) => void
  readonly onWords: () => void
  readonly onErrors: () => void
  readonly onIdioms: () => void
  readonly onStories: () => void
}

/** Review: train what you like, without a limit. One mode, one button, then the stories and the learner's own words, mistakes and idioms. */
export function ReviewHome({ today, onSession, onWords, onErrors, onIdioms, onStories }: ReviewHomeProps): React.JSX.Element {
  const t = useAppT()
  const texts = useReasonTexts()
  const { colors, spacing, typography } = useTheme()
  const { modules, pair, progress, stories } = usePractice()
  const [mode, setMode] = useState<TrainingMode>('cards')
  const decks = useIdiomDecks(today.pair)
  const mine = modules.filter((m) => `${m.from}-${m.to}` === pair)
  const language: Language = mine[0]?.to ?? 'en'
  const counts = wordCounts(wordRows(wordCatalog(mine), today.progress))
  const mistakes = mistakesOf(today.progress, today.training, today.day, today.voice, (g) => t(`gender.${g}`)).rows.length
  const learning = decks.state === 'ready' || decks.state === 'partial' ? idiomRows(decks.idioms, progress ?? today.progress).filter((r) => r.status !== 'new').length : null
  const start = (): void => {
    const turns = mode === 'cards' ? cardTurns(today.progress, new Set(today.cards.keys()), today.day, today.zone) : exerciseTurns(mode, today.training, today.progress, today.day, today.pair)
    onSession(t(`activities.${mode}`), turns)
  }
  const wordsDesc = [plural(t, 'train.wordsValue', counts.all), ...(counts.unsure > 0 ? [plural(t, 'train.wordsUnsure', counts.unsure)] : [])].join(', ')
  return (
    <View style={{ flex: 1 }}>
      <ScreenToolbar title={t('review.title')} />
      <KitScreenScroll contentContainerStyle={{ padding: spacing.xl, gap: spacing.xl }}>
        <View style={{ gap: spacing.md }}>
          <Text style={{ color: colors.foreground, fontSize: typography.size.xxl, fontWeight: typography.weight.bold }}>{t('train.heading')}</Text>
          <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.lg }}>{t('train.subheading')}</Text>
        </View>
        <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.md, paddingHorizontal: spacing.md }}>{t('train.modeTitle')}</Text>
        <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.lg }}>
          {modeStates(today.voice, today.pair).map((state) => (
            <ModeCard key={state.id} icon={ICONS[state.id]} title={t(`activities.${state.id}`)} hint={t(`train.mode.${state.id}Hint`, { language: t(`lang.${language}`) })} selected={mode === state.id} unavailable={state.reason === null ? null : texts.reason(state.reason)} onPress={() => setMode(state.id)} testID={`mode-${state.id}`} />
          ))}
        </View>
        <Button label={t(`train.start.${mode}`)} size="lg" onPress={start} testID="train-start" />
        <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.md, paddingHorizontal: spacing.md }}>{t('train.mine')}</Text>
        <Section>
          {stories === null ? null : <Row icon="book-open" label={t('stories.title')} description={t('stories.rowHint')} onPress={onStories} testID="train-stories" />}
          <Row icon="library" label={t('train.words')} description={wordsDesc} onPress={onWords} testID="train-words" />
          <Row icon="rotate-ccw" label={t('train.mistakes')} description={mistakes === 0 ? t('train.none') : t('train.mistakesValue', { n: mistakes })} onPress={onErrors} testID="train-errors" />
          <Row icon="quote" label={t('train.idioms')} {...(learning === null ? {} : { description: learning === 0 ? t('train.none') : t('train.idiomsValue', { n: learning }) })} onPress={onIdioms} last testID="train-idioms" />
        </Section>
      </KitScreenScroll>
    </View>
  )
}
