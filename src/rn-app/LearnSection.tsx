import { useState } from 'react'
import { Text, View } from 'react-native'
import { EmptyState, KitScreenScroll, MenuRow, ScreenToolbar, SelectRow, Section, StatTile, useKitTheme } from '@dominevo/viewer-kit'
import { LEVELS, type Language, type Lesson, type LevelContent, type Level, type PlacementTest } from '../shared/content-schema.js'
import { addWords, currentStreak, dueCount, exercisesDone, lessonFinished, lessonScoreOf, markExercise, runComplete, setLevel, startRepeat, unitDone } from '../shared/progress.js'
import { placeLevel } from '../shared/placement.js'
import { ContentNotice } from './ContentNotice.js'
import { ExercisePlayer } from './ExercisePlayer.js'
import { cardsMetIn } from './model/review-words.js'
import { recogniseCard } from '../shared/id-maps.js'
import { levelAfterProgress } from './model/level-flow.js'
import { percent } from './model/format.js'
import { deviceTimeZone } from '../shared/time-zone.js'
import { usePractice } from './practice.js'
import { usePushedScreen } from './pushed-screen.js'
import { ActionButton, LevelBadge, Note } from './ui.js'
import { useAppT } from './use-t.js'

type View_ =
  | { readonly kind: 'list' }
  | { readonly kind: 'lesson'; readonly lesson: Lesson; readonly doneIds: readonly string[] }
  | { readonly kind: 'lesson-done'; readonly lesson: Lesson }
  | { readonly kind: 'placement'; readonly test: PlacementTest }
  | { readonly kind: 'placement-done'; readonly level: Level }

const levelIndex = (level: Level): number => LEVELS.indexOf(level)
const byLevel = (a: LevelContent, b: LevelContent): number => levelIndex(a.level) - levelIndex(b.level)

/** Learn: the level, the streak and what is due, then the units and lessons of the levels read from the hub. */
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
  if (practice.needsUpdate && progress === null) return <EmptyState icon="download" title={t('learn.updateTitle')} body={t('learn.updateBody')} />
  if (practice.content !== 'ready') return <ContentNotice icon="book" />
  if (modules.length === 0 || pair === null || progress === null) return <EmptyState icon="book" title={t('content.loadingTitle')} body={t('content.loadingBody')} />
  const mine = modules.filter((m) => `${m.from}-${m.to}` === pair).toSorted(byLevel)
  const level: Level = progress.level ?? 'A1'
  const available = mine.map((m) => m.level)
  const language: Language = mine[0]?.to ?? 'en'

  /** A finished lesson starts again from the first exercise; one left part-way resumes at the next. */
  const startLesson = (lesson: Lesson): void => {
    const ids = lesson.exercises.map((e) => e.id)
    const record = progress.completed[lesson.id]
    if (runComplete(record, ids)) {
      update((p, now) => startRepeat(p, lesson.id, ids, now))
      setView({ kind: 'lesson', lesson, doneIds: [] })
      return
    }
    setView({ kind: 'lesson', lesson, doneIds: ids.filter((id) => record?.outcomes[id] !== undefined) })
  }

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
        language={language}
        onExit={() => setView({ kind: 'list' })}
        onFinish={(summary) => {
          // A skipped or ungraded exercise says nothing about the level: only right and wrong are placed on.
          const placed = placeLevel(
            view.test.items.flatMap((item) => {
              const outcome = summary.first[item.exercise.id]
              return outcome === 'right' || outcome === 'wrong' ? [{ level: item.level, correct: outcome === 'right' }] : []
            }),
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
        key={lesson.id}
        title={lesson.title}
        exercises={lesson.exercises}
        language={language}
        doneIds={view.doneIds}
        onExit={() => setView({ kind: 'list' })}
        onSettled={(settled) => {
          // The outcome of the first attempt is all that is stored; a skipped exercise feeds nothing, and
          // only an exercise actually done brings its words to the review.
          update((p, now) => {
            const marked = markExercise(p, lesson.id, settled.exercise.id, settled.outcome, now, deviceTimeZone(), lesson.exercises.map((e) => e.id))
            return settled.outcome === 'skipped' ? marked : addWords(marked, cardsMetIn(settled.exercise), now)
          })
        }}
        onFinish={() => {
          update((p, now) => setLevel(p, levelAfterProgress(p, mine, p.level ?? 'A1'), now))
          setView({ kind: 'lesson-done', lesson })
        }}
      />
    )
  }
  const words = (lesson: Lesson): number => lesson.items.filter((item) => progress.cards[recogniseCard(item.id)] !== undefined).length
  // The score is computed from the whole lesson, so a lesson done in two sittings is scored on all of it; nothing graded has none.
  const lessonResult = (lesson: Lesson): string => {
    const score = lessonScoreOf(progress, lesson.id, lesson.exercises.map((e) => e.id))
    return score === null ? t('learn.lessonNoScore', { words: words(lesson) }) : t('learn.lessonScore', { score: percent(score), words: words(lesson) })
  }
  if (view.kind === 'lesson-done') {
    return (
      <EmptyState
        icon="check"
        title={t('learn.lessonDone', { title: view.lesson.title })}
        body={lessonResult(view.lesson)}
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

        {practice.needsUpdate ? <Note>{t('learn.updateBody')}</Note> : null}
        {practice.unreadableLevels.length > 0 ? <Note>{t('content.levelsHidden', { levels: practice.unreadableLevels.map((u) => u.level).join(', ') })}</Note> : null}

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
                  const ids = lesson.exercises.map((e) => e.id)
                  const finished = lessonFinished(progress, lesson.id, ids)
                  const done = exercisesDone(progress, lesson.id, ids)
                  const score = lessonScoreOf(progress, lesson.id, ids)
                  // A lesson left half-way shows how far it got, not a check or 0%.
                  const trailing = locked
                    ? t('learn.locked', { level: module.level })
                    : done > 0 && done < ids.length
                      ? t('learn.lessonProgress', { n: done, total: ids.length })
                      : !finished
                        ? t(`topic.${lesson.topic}`)
                        : score === null
                          ? t('learn.noScore')
                          : percent(score)
                  return (
                    <MenuRow
                      key={lesson.id}
                      label={lesson.title}
                      icon={locked ? 'lock' : finished ? 'check' : 'book'}
                      disabled={locked}
                      onPress={() => startLesson(lesson)}
                      trailing={<Text style={{ color: colors.foregroundMuted }}>{trailing}</Text>}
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
