import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { EmptyState, Icon, KitScreenScroll, ScreenToolbar, Section } from '@dominevo/viewer-kit'
import { Button, Row } from '../kit.js'
import type { Gender, Lesson } from '../../shared/content-schema.js'
import { percent } from '../model/format.js'
import { reviewLine } from '../model/review-line.js'
import { resultEntries, type ResultEntry } from '../model/result-entries.js'
import type { Mistakes } from '../../shared/mistakes.js'
import type { LessonResult as Result } from '../model/lesson-result.js'
import type { SaveNotice } from '../model/save-notice.js'
import { Bar } from '../path/Bar.js'
import { SaveNoticeLine } from '../path/SaveNoticeLine.js'
import { plural } from '../plural.js'
import { useTheme } from '../theme.js'
import { useAppT } from '../use-t.js'
import { useVoice } from '../voice.js'

export interface LessonResultProps {
  readonly lesson: Lesson
  readonly result: Result
  /** Words of the lesson now in the review. */
  readonly words: number
  /** Over the whole lesson, from the first attempts; null when nothing was graded. */
  readonly score: number | null
  /** Mistakes of this sitting answered right on a later ask. */
  readonly recovered: number
  /** The mistakes list: what the learner chose is read from it. */
  readonly mistakes: Mistakes
  readonly next: Lesson | null
  readonly saving: SaveNotice | null
  readonly onBack: () => void
  readonly onDone: () => void
  readonly onNext: (lesson: Lesson) => void
}

function Stat({ value, label }: { readonly value: number; readonly label: string }): React.JSX.Element {
  const { colors, radius, spacing, typography } = useTheme()
  return (
    <View style={{ flex: 1, gap: spacing.xs, padding: spacing.lg, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }}>
      <Text style={{ color: colors.foreground, fontSize: typography.size.xxl, fontWeight: typography.weight.bold }}>{value}</Text>
      <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.md }}>{label}</Text>
    </View>
  )
}

/** The play button of a row: the phone reads the right form; pressing it again stops it. A busy or failed phone just stays quiet. */
function PlayAction({ text, testID }: { readonly text: string; readonly testID: string }): React.JSX.Element {
  const t = useAppT()
  const { colors, spacing, typography } = useTheme()
  const voice = useVoice()
  const [playing, setPlaying] = useState(false)
  const press = (): void => {
    if (playing) {
      voice.stopSpeaking()
      return
    }
    setPlaying(true)
    voice.speak(text).then(() => setPlaying(false))
  }
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={playing ? t('voice.listen.stop') : t('voice.listen.play')} onPress={press} hitSlop={spacing.md} testID={testID}>
      <Icon name={playing ? 'square' : 'volume-2'} size={typography.size.xl} color={colors.foregroundMuted} />
    </Pressable>
  )
}

/**
 * The end of a lesson: right and wrong over the whole lesson, what to review (the right form and why), what
 * was skipped (never a mistake), and the way on to the next lesson.
 */
export function LessonResult({ lesson, result, words, score, recovered, mistakes, next, saving, onBack, onDone, onNext }: LessonResultProps): React.JSX.Element {
  const t = useAppT()
  const { colors, spacing, typography } = useTheme()
  const voice = useVoice()
  const genderLabel = (gender: Gender): string => t(`gender.${gender}`)
  const entries = resultEntries(result.review, mistakes, genderLabel)
  const entryOf = (id: string): ResultEntry | undefined => entries.find((e) => e.id === id)
  // A lesson of only exercises this device cannot do has nothing to count: no "0 of 0", no full bar.
  if (result.total === 0) {
    return (
      <View style={{ flex: 1 }}>
        <ScreenToolbar title={lesson.title} onBack={onBack} />
        <EmptyState icon="mic-off" title={t('result.emptyTitle')} body={t('result.emptyBody')} action={{ label: t('result.done'), onPress: onDone }} />
      </View>
    )
  }
  return (
    <View style={{ flex: 1 }}>
      <ScreenToolbar title={lesson.title} subtitle={t('player.progress', { n: result.total, total: result.total })} onBack={onBack} />
      <View style={{ paddingHorizontal: spacing.xl, paddingTop: spacing.lg }}>
        <Bar fraction={1} />
      </View>
      <KitScreenScroll contentContainerStyle={{ padding: spacing.xl, gap: spacing.xl }}>
        <SaveNoticeLine notice={saving} />
        <View style={{ gap: spacing.sm }}>
          <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: typography.size.xxxl, fontWeight: typography.weight.bold }}>
            {t('result.title')}
          </Text>
          <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.xl }}>{lesson.canDo}</Text>
          {score === null ? null : <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.lg }}>{t('result.score', { score: percent(score) })}</Text>}
        </View>
        <View style={{ flexDirection: 'row', gap: spacing.lg }}>
          <Stat value={words} label={t('result.words')} />
          <Stat value={result.right} label={t('result.right')} />
          <Stat value={result.wrong} label={t('result.wrong')} />
        </View>
        {recovered === 0 ? null : <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.lg }}>{plural(t, 'result.recovered', recovered)}</Text>}
        {result.review.length === 0 ? null : (
          <Section title={t('result.toReview')}>
            {result.review.map((exercise, i) => {
              const entry = entryOf(exercise.id)
              const speech = voice.caps.speak ? (entry?.speech ?? null) : null
              const chosen = entry?.chosen ?? null
              const description = [chosen === null ? null : t('result.chose', { answer: chosen }), exercise.explanation].filter((part) => part !== null && part !== '').join(' ')
              return (
                <Row
                  key={exercise.id}
                  label={entry?.title ?? reviewLine(exercise, genderLabel)}
                  description={description === '' ? undefined : description}
                  right={speech === null ? undefined : <PlayAction text={speech} testID={`result-play-${exercise.id}`} />}
                  last={i === result.review.length - 1}
                />
              )
            })}
          </Section>
        )}
        {result.skipped === 0 && words === 0 ? null : (
          <Section>
            {result.skipped === 0 ? null : <Row icon="mic-off" label={plural(t, 'result.skipped', result.skipped)} description={t('result.skippedNote')} last={words === 0} />}
            {words === 0 ? null : <Row icon="repeat" label={plural(t, 'result.reviewWords', words)} description={t('result.reviewWordsNote')} last testID="result-words" />}
          </Section>
        )}
      </KitScreenScroll>
      <View style={{ padding: spacing.xl, gap: spacing.lg, borderTopWidth: 1, borderTopColor: colors.border }}>
        <Button label={t('result.done')} size="lg" onPress={onDone} testID="result-done" />
        {next === null ? null : (
          <Pressable accessibilityRole="link" onPress={() => onNext(next)} testID="result-next" style={{ alignItems: 'center', paddingVertical: spacing.sm }}>
            <Text style={{ color: colors.primaryFill, fontSize: typography.size.lg, fontWeight: typography.weight.medium }}>{t('result.next', { title: next.title })}</Text>
          </Pressable>
        )}
      </View>
    </View>
  )
}
