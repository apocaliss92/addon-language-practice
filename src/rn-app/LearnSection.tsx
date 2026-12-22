import { useState } from 'react'
import { Text, View } from 'react-native'
import { EmptyState, KitScreenScroll, MenuRow, ScreenToolbar, SelectRow, Section, StatTile, useKitTheme } from '@dominevo/viewer-kit'
import { LEVELS, type ContentModule, type Lesson, type Level, type PlacementTest } from '../shared/content-schema.js'
import { addWords, completeLesson, currentStreak, dueCount, setLevel, unitDone } from '../shared/progress.js'
import { placeLevel } from '../shared/placement.js'
import { ExercisePlayer } from './ExercisePlayer.js'
import { lessonScore } from './model/grade.js'
import { levelAfterProgress } from './model/level-flow.js'
import { percent } from './model/format.js'
import { deviceTimeZone } from '../shared/time-zone.js'
import { usePractice } from './practice.js'
import { usePushedScreen } from './pushed-screen.js'
import { ActionButton, LevelBadge, Note } from './ui.js'
import { useAppT } from './use-t.js'

type View_ =
  | { readonly kind: 'list' }
  | { readonly kind: 'lesson'; readonly lesson: Lesson }
  | { readonly kind: 'lesson-done'; readonly lesson: Lesson; readonly score: number }
  | { readonly kind: 'placement'; readonly test: PlacementTest }
  | { readonly kind: 'placement-done'; readonly level: Level }

const levelIndex = (level: Level): number => LEVELS.indexOf(level)
const byLevel = (a: ContentModule, b: ContentModule): number => levelIndex(a.level) - levelIndex(b.level)

/** Learn: the level, the streak and what is due, then the units and lessons of the downloaded modules. */
export function LearnSection(): React.JSX.Element {
  const t = useAppT()
  const { colors, spacing } = useKitTheme()
  const practice = usePractice()
  const { modules, pair, pairs, progress, update } = practice
  const [view, setView] = useState<View_>({ kind: 'list' })
  const [placementError, setPlacementError] = useState<string | null>(null)
  // A lesson, the placement test and their result pages are pushed screens: no section bar, and Back returns to the list.
  usePushedScreen(view.kind !== 'list', () => setView({ kind: 'list' }))

  if (!practice.ready) return <EmptyState icon="book" title={t('common.loading')} />
  if (modules.length === 0 || pair === null || progress === null) {
    return <EmptyState icon="download" title={t('learn.emptyTitle')} body={t('learn.emptyBody')} />
  }
  const mine = modules.filter((m) => `${m.from}-${m.to}` === pair).toSorted(byLevel)
  const level: Level = progress.level ?? 'A1'
  const available = mine.map((m) => m.level)

  const startPlacement = (): void => {
    setPlacementError(null)
    practice.loadPlacement().then(
      (test) => (test === null ? setPlacementError(t('learn.placementMissing')) : setView({ kind: 'placement', test })),
      () => setPlacementError(t('learn.placementOffline')),
    )
  }

  if (view.kind === 'placement') {
    return (
      <ExercisePlayer
        title={t('learn.placementTitle')}
        exercises={view.test.items.map((item) => item.exercise)}
        silent
        onExit={() => setView({ kind: 'list' })}
        onFinish={(results) => {
          const placed = placeLevel(
            view.test.items.map((item, i) => ({ level: item.level, correct: results[i] === true })),
            available,
          )
          update((p, now) => setLevel(p, placed, now))
          setView({ kind: 'placement-done', level: placed })
        }}
      />
    )
  }
  if (view.kind === 'placement-done') {
    return <EmptyState icon="check" title={t('learn.placedTitle', { level: view.level })} body={t('learn.placedBody')} action={{ label: t('common.continue'), onPress: () => setView({ kind: 'list' }) }} />
  }
  if (view.kind === 'lesson') {
    const lesson = view.lesson
    return (
      <ExercisePlayer
        title={lesson.title}
        exercises={lesson.exercises}
        onExit={() => setView({ kind: 'list' })}
        onFinish={(results) => {
          const score = lessonScore(results)
          update((p, now) => {
            const done = addWords(completeLesson(p, lesson.id, score, now, deviceTimeZone()), lesson.words, now)
            return setLevel(done, levelAfterProgress(done, mine, done.level ?? 'A1'), now)
          })
          setView({ kind: 'lesson-done', lesson, score })
        }}
      />
    )
  }
  if (view.kind === 'lesson-done') {
    return (
      <EmptyState
        icon="check"
        title={t('learn.lessonDone', { title: view.lesson.title })}
        body={t('learn.lessonScore', { score: percent(view.score), words: view.lesson.words.length })}
        action={{ label: t('common.continue'), onPress: () => setView({ kind: 'list' }) }}
      />
    )
  }

  return (
    <View style={{ flex: 1 }}>
      <ScreenToolbar title={t('learn.title')} />
      <KitScreenScroll contentContainerStyle={{ padding: spacing.xl, gap: spacing.xl }}>
        {pairs.length > 1 ? (
          <Section>
            <SelectRow label={t('learn.language')} options={pairs.map((p) => ({ value: p, label: pairLabel(p, t) }))} value={pair} onChange={practice.choosePair} last />
          </Section>
        ) : null}

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xl }}>
          {progress.level === null ? null : <LevelBadge label={progress.level} />}
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.foreground, fontWeight: '600' }}>{pairLabel(pair, t)}</Text>
            <Note>{progress.level === null ? t('learn.noLevel') : t('learn.levelLine', { level: progress.level })}</Note>
          </View>
        </View>

        <View style={{ flexDirection: 'row', gap: spacing.lg }}>
          <View style={{ flex: 1 }}>
            <StatTile label={t('learn.streak')} value={currentStreak(progress, new Date(), deviceTimeZone())} unit={t('learn.days')} icon="flame" />
          </View>
          <View style={{ flex: 1 }}>
            <StatTile label={t('learn.due')} value={dueCount(progress, new Date())} unit={t('learn.words')} icon="layers" />
          </View>
        </View>

        {progress.level === null ? (
          <View style={{ gap: spacing.md }}>
            <ActionButton label={t('learn.takePlacement')} onPress={startPlacement} />
            <ActionButton label={t('learn.startA1')} tone="neutral" onPress={() => update((p, now) => setLevel(p, available[0] ?? 'A1', now))} />
            {placementError === null ? null : <Note>{placementError}</Note>}
          </View>
        ) : (
          <ActionButton label={t('learn.retakePlacement')} tone="neutral" onPress={startPlacement} />
        )}

        {mine.map((module) =>
          module.units.map((unit) => {
            const locked = levelIndex(module.level) > levelIndex(level)
            return (
              <Section key={unit.id} title={`${module.level} · ${unit.title}`} titleValue={unitDone(unit, progress) ? t('learn.unitDone') : undefined}>
                {unit.lessons.map((lesson) => {
                  const best = progress.completed[lesson.id]
                  return (
                    <MenuRow
                      key={lesson.id}
                      label={lesson.title}
                      icon={locked ? 'lock' : best === undefined ? 'book' : 'check'}
                      disabled={locked}
                      onPress={() => setView({ kind: 'lesson', lesson })}
                      trailing={<Text style={{ color: colors.foregroundMuted }}>{locked ? t('learn.locked', { level: module.level }) : best === undefined ? t(`skill.${lesson.skill}`) : percent(best.score)}</Text>}
                      testID={`lesson-${lesson.id}`}
                    />
                  )
                })}
              </Section>
            )
          }),
        )}
      </KitScreenScroll>
    </View>
  )
}

/** `en-it` as the sentence the person reads: "English to Italian". */
export function pairLabel(pair: string, t: ReturnType<typeof useAppT>): string {
  const [from = '', to = ''] = pair.split('-')
  return t('pair.label', { from: t(`lang.${from}`), to: t(`lang.${to}`) })
}
