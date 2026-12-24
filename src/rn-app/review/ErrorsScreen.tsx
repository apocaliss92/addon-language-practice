import { useMemo, useState } from 'react'
import { Text, View } from 'react-native'
import { EmptyState, KitScreenScroll, ScreenToolbar } from '@dominevo/viewer-kit'
import { Button, Row } from '../kit.js'
import { profileOf } from '../../shared/languages/index.js'
import { articleNamesOf, estimateMinutes, lessonFactsOf, mistakeTurns, mistakesOf, topicLineOf, topicsOf, type MistakeRow, type MistakeTopic, type TopicContext } from '../model/review/errors.js'
import type { Turn } from '../model/today/run.js'
import { spokenFormOf } from '../model/result-entries.js'
import { Notice } from '../path/Notice.js'
import { plural } from '../plural.js'
import { usePractice } from '../practice.js'
import { usePushedScreen } from '../pushed-screen.js'
import { useTheme } from '../theme.js'
import type { TodayData } from '../today/use-today.js'
import { useAppT } from '../use-t.js'
import { useLearnedLanguage } from '../voice-texts.js'
import { ListenLine } from '../voice/ListenButton.js'
import { useLearned } from '../voice/use-learned.js'
import { ListGroup } from './ListGroup.js'
import { MistakeLine } from './MistakeLine.js'
import { useGrammarSpine } from './use-grammar-spine.js'

export interface ErrorsScreenProps {
  readonly today: TodayData
  readonly onBack: () => void
  readonly onTrain: (turns: readonly Turn[]) => void
}

/** The button that trains `rows`: how many and about how long. */
function TrainButton({ rows, onTrain }: { readonly rows: readonly MistakeRow[]; readonly onTrain: (turns: readonly Turn[]) => void }): React.JSX.Element {
  const t = useAppT()
  const n = rows.length
  return <Button label={t(`errors.train.${n === 1 ? 'one' : 'other'}`, { n, m: estimateMinutes(n) })} size="lg" onPress={() => onTrain(mistakeTurns(rows))} testID="errors-train" />
}

/** The rule of the topic, as its lesson opens with it: the text, then an example with its translation. */
function RuleBox({ topic }: { readonly topic: MistakeTopic }): React.JSX.Element | null {
  const { colors, spacing, typography } = useTheme()
  const t = useAppT()
  if (topic.rule === null) return null
  const example = topic.rule.examples[0]
  return (
    <ListGroup title={t('errors.rule')} testID="errors-rule">
      <View style={{ padding: spacing.xl, gap: spacing.lg }}>
        <Text style={{ color: colors.foreground, fontSize: typography.size.lg }}>{topic.rule.text}</Text>
        {example === undefined ? null : (
          <View style={{ gap: spacing.xs }}>
            <ListenLine text={example.text} place="errors.rule" testID="errors-rule-play">
              <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.md }}>{example.text}</Text>
            </ListenLine>
            <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.md }}>{example.translation}</Text>
          </View>
        )}
      </View>
    </ListGroup>
  )
}

/** One topic: the rule, then each mistake with what was answered, the right form and why. Trains this topic only. */
function TopicScreen({ topic, onBack, onTrain }: { readonly topic: MistakeTopic; readonly onBack: () => void; readonly onTrain: (turns: readonly Turn[]) => void }): React.JSX.Element {
  const t = useAppT()
  const { spacing } = useTheme()
  const learned = useLearned()
  return (
    <View style={{ flex: 1 }}>
      <ScreenToolbar title={topic.name} subtitle={t('train.mistakesValue', { n: topic.rows.length })} onBack={onBack} />
      <KitScreenScroll contentContainerStyle={{ padding: spacing.xl, gap: spacing.xl }}>
        <TrainButton rows={topic.rows} onTrain={onTrain} />
        <RuleBox topic={topic} />
        <ListGroup title={t('errors.yours')} count={String(topic.rows.length)} testID="errors-topic-mistakes">
          {topic.rows.map((row, i) => (
            <MistakeLine key={row.id} line={row.line} explanation={row.explanation} wrong={row.wrong} speech={spokenFormOf(row.exercise, learned)} last={i === topic.rows.length - 1} testID={`mistake-${row.id}`} />
          ))}
        </ListGroup>
      </KitScreenScroll>
    </View>
  )
}

/** The learner's mistakes by topic, in two sections: the grammar and the words. A topic holds the rule and each mistake; training is one button, for all or for one topic. */
export function ErrorsScreen({ today, onBack, onTrain }: ErrorsScreenProps): React.JSX.Element {
  const t = useAppT()
  const { spacing } = useTheme()
  const { modules } = usePractice()
  const language = useLearnedLanguage()
  const { labels: spine, failed: spineFailed, retry: retrySpine } = useGrammarSpine()
  const [open, setOpen] = useState<string | null>(null)
  usePushedScreen(true, open === null ? onBack : () => setOpen(null))
  const mistakes = useMemo(() => mistakesOf(today.progress, today.training, today.day, today.voice, (g) => t(`gender.${g}`)), [today.progress, today.training, today.day, today.voice, t])
  const context = useMemo<TopicContext>(
    () => ({
      lessons: lessonFactsOf(modules),
      spine,
      names: { articles: t('errors.topic.articles', { articles: language === null ? '' : articleNamesOf(profileOf(language)) }), meaning: t('errors.topic.meaning'), spelling: t('errors.topic.spelling'), sentences: t('errors.topic.sentences'), forms: t('errors.topic.forms'), other: t('errors.topic.other') },
    }),
    [modules, spine, language, t],
  )
  const sections = useMemo(() => topicsOf(mistakes.rows, context), [mistakes.rows, context])
  const n = mistakes.rows.length
  const topic = [...sections.grammar, ...sections.words].find((candidate) => candidate.key === open)
  if (topic !== undefined) return <TopicScreen topic={topic} onBack={() => setOpen(null)} onTrain={onTrain} />
  return (
    <View style={{ flex: 1 }}>
      <ScreenToolbar title={t('errors.title')} subtitle={n === 0 ? undefined : t('train.mistakesValue', { n })} onBack={onBack} />
      {n === 0 && mistakes.blocked === 0 ? (
        <EmptyState icon="check" title={t('errors.emptyTitle')} body={t('errors.emptyBody')} />
      ) : (
        <KitScreenScroll contentContainerStyle={{ padding: spacing.xl, gap: spacing.xl }}>
          {spineFailed ? (
            <View style={{ gap: spacing.lg }}>
              <Notice icon="triangle-alert" text={t('errors.spineFailed')} testID="errors-spine-failed" />
              <Button label={t('errors.spineRetry')} kind="secondary" onPress={retrySpine} testID="errors-spine-retry" />
            </View>
          ) : null}
          {n === 0 ? null : <TrainButton rows={mistakes.rows} onTrain={onTrain} />}
          {(['grammar', 'words'] as const).map((id) => {
            const topics = sections[id]
            if (topics.length === 0) return null
            return (
              <ListGroup key={id} title={t(`errors.section.${id}`)} count={String(topics.reduce((sum, candidate) => sum + candidate.rows.length, 0))} testID={`errors-section-${id}`}>
                {topics.map((candidate, i) => (
                  <Row key={candidate.key} label={candidate.name} description={language === null ? candidate.latest.line : topicLineOf(candidate.latest, profileOf(language))} value={String(candidate.rows.length)} onPress={() => setOpen(candidate.key)} last={i === topics.length - 1} testID={`errors-topic-${candidate.key}`} />
                ))}
              </ListGroup>
            )
          })}
          {mistakes.blocked === 0 ? null : <Notice icon="info" text={plural(t, 'errors.blocked', mistakes.blocked)} testID="errors-blocked" />}
        </KitScreenScroll>
      )}
    </View>
  )
}
