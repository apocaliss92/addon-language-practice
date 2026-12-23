import { useState } from 'react'
import { Text, View } from 'react-native'
import { KitScreenScroll, ScreenToolbar, Section } from '@dominevo/viewer-kit'
import { Button, Row } from '../kit.js'
import type { Idiom } from '../../shared/content-schema.js'
import { practiceFor, practiceTurns } from '../model/review/idiom-list.js'
import { Notice } from '../path/Notice.js'
import { Pills } from '../path/Pills.js'
import { plural } from '../plural.js'
import { usePushedScreen } from '../pushed-screen.js'
import { useTheme } from '../theme.js'
import type { TodayData } from '../today/use-today.js'
import { useAppT } from '../use-t.js'
import { ListenButton, ListenLine } from '../voice/ListenButton.js'
import { FreeSession } from './FreeSession.js'

function Block({ title, text }: { readonly title: string; readonly text: string }): React.JSX.Element {
  const { colors, spacing, typography } = useTheme()
  return (
    <View style={{ gap: spacing.sm }}>
      <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.md }}>{title}</Text>
      <Text style={{ color: colors.foreground, fontSize: typography.size.xl }}>{text}</Text>
    </View>
  )
}

export interface IdiomDetailProps {
  readonly idiom: Idiom
  readonly today: TodayData
  readonly onBack: () => void
}

/** One idiom, whole: how it reads word for word, what it means, how it says in the learner's language, examples and usage; and its questions when the content has any. */
export function IdiomDetail({ idiom, today, onBack }: IdiomDetailProps): React.JSX.Element {
  const t = useAppT()
  const { colors, spacing, radius, typography } = useTheme()
  const [practising, setPractising] = useState(false)
  usePushedScreen(!practising, onBack)
  const questions = practiceFor(today.pool, idiom.id)
  if (practising) return <FreeSession today={today} title={idiom.term} turns={practiceTurns(questions)} onExit={() => setPractising(false)} />
  return (
    <View style={{ flex: 1 }}>
      <ScreenToolbar title={t('idiomView.title')} onBack={onBack} />
      <KitScreenScroll contentContainerStyle={{ padding: spacing.xl, gap: spacing.xl }}>
        <ListenLine text={idiom.term} place="idiom.term" testID="idiom-play">
          <Text testID="idiom-term" style={{ color: colors.foreground, fontSize: typography.size.xxxl, fontWeight: typography.weight.bold }}>{idiom.term}</Text>
        </ListenLine>
        <Pills labels={[idiom.level, t(`idioms.register.${idiom.register}`)]} />
        <View style={{ gap: spacing.xl, padding: spacing.xl, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }}>
          <Block title={t('idiomView.literal')} text={`«${idiom.literal}»`} />
          <Block title={t('idiomView.meaning')} text={idiom.meaning} />
          {idiom.equivalent === undefined ? null : <Block title={t(idiom.equivalence === 'same-image' ? 'idiomView.equivalentSame' : 'idiomView.equivalentDifferent')} text={idiom.equivalent} />}
        </View>
        {questions.length === 0 ? null : <Button label={plural(t, 'idioms.practice', questions.length)} size="lg" onPress={() => setPractising(true)} testID="idiom-practise" />}
        <Section title={t('idiomView.examples')}>
          {idiom.examples.map((example, i) => (
            <Row key={example.text} label={example.text} description={example.translation} right={<ListenButton text={example.text} place="idiom.example" testID={`idiom-example-play-${i}`} />} last={i === idiom.examples.length - 1} />
          ))}
        </Section>
        <Notice icon="info" text={idiom.usage} />
      </KitScreenScroll>
    </View>
  )
}
