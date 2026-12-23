import { View } from 'react-native'
import { KitScreenScroll, ScreenToolbar, Section } from '@dominevo/viewer-kit'
import { Button, Row } from '../kit.js'
import type { Level } from '../../shared/content-schema.js'
import type { LessonRow, ReadyUnitRow } from '../model/path.js'
import { plural } from '../plural.js'
import { useTheme } from '../theme.js'
import { useAppT } from '../use-t.js'
import { useGrammarLabels } from '../review/use-grammar-spine.js'
import { unitTopics } from '../model/unit-topics.js'
import type { SaveNotice } from '../model/save-notice.js'
import { Notice } from './Notice.js'
import { SaveNoticeLine } from './SaveNoticeLine.js'
import { Pills } from './Pills.js'
import { StateDisc } from './StateDisc.js'
import { lessonSubtitle } from './unit-text.js'

export interface UnitScreenProps {
  readonly level: Level
  readonly unitCount: number
  readonly row: ReadyUnitRow
  readonly saving: SaveNotice | null
  readonly onBack: () => void
  readonly onOpenLesson: (lesson: LessonRow) => void
}

/** What the unit teaches (the short labels of its grammar points, never a lesson's sentence) and its word count, said once. */
function facts(row: ReadyUnitRow, spine: ReadonlyMap<string, string>, words: (n: number) => string): readonly string[] {
  const items = new Set(row.unit.lessons.flatMap((l) => l.items.map((item) => item.id)))
  return [...unitTopics(row.unit.lessons, spine), ...(items.size === 0 ? [] : [words(items.size)])]
}

/** One unit: where it stands, the lesson to take next, and its lessons. */
export function UnitScreen({ level, unitCount, row, saving, onBack, onOpenLesson }: UnitScreenProps): React.JSX.Element {
  const t = useAppT()
  const { spacing } = useTheme()
  const spine = useGrammarLabels()
  const next = row.resume ?? row.lessons.find((l) => l.state === 'next') ?? null
  return (
    <View style={{ flex: 1 }}>
      <ScreenToolbar title={row.unit.title} subtitle={t('path.unitSubtitle', { level, n: row.number, total: unitCount })} onBack={onBack} />
      <KitScreenScroll contentContainerStyle={{ padding: spacing.xl, gap: spacing.xl }}>
        <SaveNoticeLine notice={saving} />
        {row.resume === null ? null : <Notice icon="bookmark" text={t('path.paused', { title: row.resume.lesson.title, done: row.resume.done, total: row.resume.total })} testID="paused-notice" />}
        <Pills labels={facts(row, spine, (n) => plural(t, 'path.words', n))} />
        {next === null ? null : <Button label={t(next.state === 'in-progress' ? 'path.continueLesson' : 'path.startLesson', { title: next.lesson.title })} size="lg" onPress={() => onOpenLesson(next)} testID="continue-unit" />}
        <Section>
          {row.lessons.map((lesson, i) => (
            <Row
              key={lesson.lesson.id}
              label={lesson.lesson.title}
              description={lessonSubtitle(t, lesson)}
              last={i === row.lessons.length - 1}
              leading={
                <StateDisc
                  number={i + 1}
                  state={lesson.state === 'done' ? { kind: 'done' } : { kind: 'ring', fraction: lesson.total === 0 ? 0 : lesson.done / lesson.total, current: lesson.state !== 'open' }}
                  label={t('path.ringLabel', { done: lesson.done, total: lesson.total })}
                />
              }
              onPress={() => onOpenLesson(lesson)}
              testID={`lesson-${lesson.lesson.id}`}
            />
          ))}
        </Section>
      </KitScreenScroll>
    </View>
  )
}
