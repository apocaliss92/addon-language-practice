import { Text, View } from 'react-native'
import { KitScreenScroll, ScreenToolbar, Section } from '@dominevo/viewer-kit'
import { Button, Row } from '../kit.js'
import type { Lesson } from '../../shared/content-schema.js'
import { useTheme } from '../theme.js'
import { useAppT } from '../use-t.js'
import { ListenButton } from '../voice/ListenButton.js'
import { lessonHeading } from '../model/lesson-heading.js'
import { useGrammarLabels } from '../review/use-grammar-spine.js'
import type { SaveNotice } from '../model/save-notice.js'
import { Bar } from './Bar.js'
import { SaveNoticeLine } from './SaveNoticeLine.js'

export interface LessonIntroProps {
  readonly lesson: Lesson
  readonly done: number
  readonly saving: SaveNotice | null
  readonly onBack: () => void
  readonly onStart: () => void
}

/** The rule a lesson teaches, with its examples, before the first exercise; one button goes on. */
export function LessonIntro({ lesson, done, saving, onBack, onStart }: LessonIntroProps): React.JSX.Element {
  const t = useAppT()
  const { colors, spacing, typography } = useTheme()
  const total = lesson.exercises.length
  const spine = useGrammarLabels()
  return (
    <View style={{ flex: 1 }}>
      <ScreenToolbar title={lesson.title} subtitle={t('path.exercisesDone', { done, total })} onBack={onBack} />
      <View style={{ paddingHorizontal: spacing.xl, paddingTop: spacing.lg }}>
        <Bar fraction={total === 0 ? 0 : done / total} />
      </View>
      <KitScreenScroll contentContainerStyle={{ padding: spacing.xl, gap: spacing.xl }}>
        <SaveNoticeLine notice={saving} />
        <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.xl, fontWeight: typography.weight.medium }}>{t('intro.rule')}</Text>
        <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: typography.size.xxxl, fontWeight: typography.weight.bold }}>
          {lessonHeading(lesson, spine)}
        </Text>
        <Text style={{ color: colors.foreground, fontSize: typography.size.xl, lineHeight: typography.size.xxl + spacing.sm }}>{lesson.intro.text}</Text>
        <Section title={t('intro.examples')}>
          {lesson.intro.examples.map((example, i) => (
            <Row key={example.text} label={example.text} description={example.translation} right={<ListenButton text={example.text} place="intro.example" testID={`intro-play-${i}`} />} last={i === lesson.intro.examples.length - 1} />
          ))}
        </Section>
      </KitScreenScroll>
      <View style={{ padding: spacing.xl, borderTopWidth: 1, borderTopColor: colors.border }}>
        <Button label={t('intro.start')} size="lg" onPress={onStart} testID="intro-start" />
      </View>
    </View>
  )
}
