import { useState } from 'react'
import { EmptyState, useHostBack } from '@dominevo/viewer-kit'
import { useKitNetwork } from './kit.js'
import { LEVELS, type Language, type Lesson, type Level, type LevelContent, type PlacementTest } from '../shared/content-schema.js'
import { closePassedRun, lessonFinished, lessonScoreOf, setLevel, startRepeat, type LessonRecord, type Progress } from '../shared/progress.js'
import { nextPlacementLevel, placeLevel, type PlacementAnswer } from '../shared/placement.js'
import { ContentNotice } from './ContentNotice.js'
import { ExercisePlayer } from './player/ExercisePlayer.js'
import { saveNotice } from './model/save-notice.js'
import type { DeviceCapabilities } from './capabilities.js'
import { useVoice } from './voice.js'
import { lessonResult, nextLesson } from './model/lesson-result.js'
import { askableIds } from './model/lesson-ids.js'
import { settleInLesson } from './model/lesson-settle.js'
import { LessonResult } from './player/LessonResult.js'
import { lessonStart } from './model/lesson-start.js'
import { recogniseCard } from '../shared/id-maps.js'
import { continueTarget, levelHere, levelPercent, unitRows, type ReadyUnitRow, type UnitRow } from './model/path.js'
import { deviceTimeZone } from '../shared/time-zone.js'
import { usePractice } from './practice.js'
import { usePushedScreen } from './pushed-screen.js'
import type { LevelTab } from './path/LevelPicker.js'
import { LessonIntro } from './path/LessonIntro.js'
import { DownloadMark } from './path/DownloadMark.js'
import { PathScreen, type PathBody, type PathFilter } from './path/PathScreen.js'
import { UnitScreen } from './path/UnitScreen.js'
import { plural } from './plural.js'
import { useAppT } from './use-t.js'

/** A placement test under way: the levels asked so far and what was answered. Kept on screen only. */
interface PlacementRun {
  readonly test: PlacementTest
  readonly caps: DeviceCapabilities
  readonly asked: readonly Level[]
  readonly answers: readonly PlacementAnswer[]
}

type View_ =
  | { readonly kind: 'list' }
  | { readonly kind: 'unit'; readonly level: Level; readonly unitId: string }
  | { readonly kind: 'intro'; readonly lesson: Lesson; /** Finished before: its exercises can be passed over. */ readonly passable: boolean; readonly record: LessonRecord | undefined; readonly doneIds: readonly string[]; readonly caps: DeviceCapabilities; readonly from: View_ }
  | { readonly kind: 'lesson'; readonly lesson: Lesson; readonly passable: boolean; readonly record: LessonRecord | undefined; readonly doneIds: readonly string[]; readonly caps: DeviceCapabilities; readonly from: View_ }
  | { readonly kind: 'lesson-done'; readonly lesson: Lesson; readonly caps: DeviceCapabilities; /** Mistakes of this sitting answered right on a later ask. */ readonly recovered: number; /** Exercises passed over in this sitting. */ readonly passed: number; readonly from: View_ }
  | { readonly kind: 'placement'; readonly run: PlacementRun; /** The level whose questions are on screen. */ readonly asking: Level }
  | { readonly kind: 'placement-done'; readonly level: Level }

const LIST: View_ = { kind: 'list' }
const levelOrder = (a: Level, b: Level): number => LEVELS.indexOf(a) - LEVELS.indexOf(b)

export interface LearnSectionProps {
  /** Open this lesson at once (Today's "Continue the lesson"): leaving it calls `onLeave` instead of showing the path. */
  readonly open?: { readonly lessonId: string; readonly onLeave: () => void }
}

/** The lesson a section opens on, started as the path would start it; the path itself when it is not there. */
function openingView(modules: readonly LevelContent[], progress: Progress | null, lessonId: string | undefined, caps: DeviceCapabilities): View_ {
  const lesson = lessonId === undefined ? undefined : modules.flatMap((m) => m.units.flatMap((u) => u.lessons)).find((l) => l.id === lessonId)
  if (lesson === undefined || progress === null) return LIST
  const record = progress.completed[lesson.id]
  const ids = askableIds(record, lesson.exercises, caps)
  const start = lessonStart(record, ids)
  return start.kind === 'repeat' ? LIST : { kind: start.intro ? 'intro' : 'lesson', lesson, passable: lessonFinished(progress, lesson.id, ids), record, doneIds: start.doneIds, caps, from: LIST }
}

/**
 * Lessons: the levels and their units read from the hub, one unit at a time, and the player behind them. Nothing is drawn
 * before the phone has said what its voice can do: a lesson opened on "not known yet" would count and settle over fewer
 * exercises than the learner is then asked.
 */
export function LearnSection(props: LearnSectionProps = {}): React.JSX.Element {
  const t = useAppT()
  const { settled } = useVoice()
  if (!settled) return <EmptyState icon="book-open" title={t('common.loading')} />
  return <LearnLoaded {...props} />
}

function LearnLoaded({ open }: LearnSectionProps): React.JSX.Element {
  const t = useAppT()
  const { caps } = useVoice()
  const practice = usePractice()
  const network = useKitNetwork()
  const { modules, pair, progress, update } = practice
  const [view, setView] = useState<View_>(() => openingView(modules, progress, open?.lessonId, caps))
  // Back to where a view came from; the path of an opened lesson is not shown, the caller gets the screen back instead.
  const goBack = (origin: View_): void => (origin.kind === 'list' && open !== undefined ? open.onLeave() : setView(origin))
  // Leaving the result of a run with exercises passed over closes that run: the lesson opens from its start next time.
  const closeRun = (done: { readonly lesson: Lesson; readonly caps: DeviceCapabilities; readonly passed: number }): void => {
    if (done.passed > 0) update((p, now) => closePassedRun(p, done.lesson.id, askableIds(p.completed[done.lesson.id], done.lesson.exercises, done.caps), now))
  }
  const [chosen, setChosen] = useState<Level | null>(null)
  const [filter, setFilter] = useState<PathFilter>('all')
  const saving = saveNotice(practice)
  const [placementError, setPlacementError] = useState<string | null>(null)
  // A lesson, the placement test and their result pages are pushed screens: no section bar, and Back returns where they came from.
  const pushed = view.kind !== 'list' && view.kind !== 'unit'
  usePushedScreen(pushed, () => {
    if (view.kind === 'lesson-done') closeRun(view)
    return view.kind === 'lesson' || view.kind === 'lesson-done' || view.kind === 'intro' ? goBack(view.from) : setView(LIST)
  })
  useHostBack(() => {
    if (view.kind !== 'unit') return false
    setView(LIST)
    return true
  })

  if (!practice.ready) return <EmptyState icon="book-open" title={t('common.loading')} />
  if (practice.needsUpdate && progress === null) return <EmptyState icon="download" title={t('learn.updateTitle')} body={t('learn.updateBody')} />
  if (practice.content !== 'ready') return <ContentNotice icon="book" />
  if (modules.length === 0 || pair === null || progress === null) return <EmptyState icon="book-open" title={t('content.loadingTitle')} body={t('content.loadingBody')} />
  const mine = modules.filter((m) => `${m.from}-${m.to}` === pair).toSorted((a, b) => levelOrder(a.level, b.level))
  const available = mine.map((m) => m.level)
  const language: Language = mine[0]?.to ?? 'en'
  const listed = (practice.catalog?.levels ?? []).filter((l) => l.pair === pair).toSorted((a, b) => levelOrder(a.level, b.level))
  const selected: Level = chosen ?? progress.level ?? available[0] ?? 'A1'

  /** A lesson not begun opens at its intro; one left part-way resumes at the next exercise; a finished one starts a new run from the intro. */
  const startLesson = (lesson: Lesson, from: View_): void => {
    const record = progress.completed[lesson.id]
    // Counted over what this device shows: an exercise it cannot do is neither done nor left.
    const ids = askableIds(record, lesson.exercises, caps)
    const start = lessonStart(record, ids)
    practice.keepUnitOf(lesson.id)
    if (start.kind === 'repeat') update((p, now) => startRepeat(p, lesson.id, ids, now))
    setView({ kind: start.intro ? 'intro' : 'lesson', lesson, passable: lessonFinished(progress, lesson.id, ids), record: start.kind === 'repeat' ? undefined : record, doneIds: start.doneIds, caps, from })
  }

  /** The next level of the test, or its end: the level is stored only here, so a test left half-way changes nothing. */
  const continuePlacement = (run: PlacementRun): void => {
    const next = nextPlacementLevel(run.asked, run.answers, available)
    if (next !== null) {
      setView({ kind: 'placement', run, asking: next })
      return
    }
    const placed = placeLevel(run.answers, available)
    update((p, now) => setLevel(p, placed, now))
    setChosen(placed)
    setView({ kind: 'placement-done', level: placed })
  }

  const startPlacement = (): void => {
    setPlacementError(null)
    practice.loadPlacement().then(
      (test) => (test === null ? setPlacementError(t('learn.placementMissing')) : continuePlacement({ test, caps, asked: [], answers: [] })),
      () => setPlacementError(t('learn.placementOffline')),
    )
  }

  if (view.kind === 'placement') {
    const { run, asking } = view
    // One sitting a level: the count on screen is of questions that are all asked, whatever comes after.
    const exercises = run.test.items.filter((item) => item.level === asking).map((item) => item.exercise)
    return (
      <ExercisePlayer
        key={asking}
        title={`${t('learn.placementTitle')} · ${asking}`}
        exercises={exercises}
        silent
        language={language}
        caps={run.caps}
        onExit={() => setView(LIST)}
        onFinish={(summary) => {
          // A skipped or ungraded exercise says nothing about the level: only right and wrong are placed on.
          const graded = exercises.flatMap((exercise) => {
            const outcome = summary.first[exercise.id]
            return outcome === 'right' || outcome === 'wrong' ? [{ level: asking, correct: outcome === 'right' }] : []
          })
          continuePlacement({ ...run, asked: [...run.asked, asking], answers: [...run.answers, ...graded] })
        }}
      />
    )
  }
  if (view.kind === 'placement-done') {
    return <EmptyState icon="check" title={t('learn.placedTitle', { level: view.level })} body={t('learn.placedBody')} action={{ label: t('common.continue'), onPress: () => setView(LIST) }} />
  }
  if (view.kind === 'intro') {
    const intro = view
    return <LessonIntro lesson={intro.lesson} saving={saving} done={intro.doneIds.length} onBack={() => goBack(intro.from)} onStart={() => setView({ kind: 'lesson', lesson: intro.lesson, passable: intro.passable, record: intro.record, doneIds: intro.doneIds, caps: intro.caps, from: intro.from })} />
  }
  if (view.kind === 'lesson') {
    const lesson = view.lesson
    const origin = view.from
    return (
      <ExercisePlayer
        key={lesson.id}
        title={lesson.title}
        exercises={lesson.exercises}
        language={language}
        caps={view.caps}
        record={view.record}
        passable={view.passable}
        saving={saving}
        onExit={() => goBack(origin)}
        onSettled={(settled) => {
          // The outcome of the first attempt is all that is stored, as soon as it is known (a wrong one before it is asked
          // again), and the level follows it: leaving after the last Check has finished the lesson all the same.
          update((p, now) => settleInLesson(p, mine, lesson, settled, now, deviceTimeZone(), view.caps))
        }}
        onFinish={(summary) => {
          setView({ kind: 'lesson-done', lesson, caps: view.caps, recovered: summary.recovered, passed: summary.passed, from: origin })
        }}
      />
    )
  }
  if (view.kind === 'lesson-done') {
    const ended = view
    const done = view.lesson
    const origin = view.from
    const words = done.items.filter((item) => progress.cards[recogniseCard(item.id)] !== undefined).length
    // Counted from the whole lesson, so a lesson done in two sittings is one result; nothing graded has no score.
    const score = lessonScoreOf(progress, done.id, askableIds(progress.completed[done.id], done.exercises, view.caps))
    const leave = (): void => {
      closeRun(ended)
      goBack(origin)
    }
    return (
      <LessonResult
        lesson={done}
        result={lessonResult(progress, done, view.caps)}
        words={words}
        score={score}
        recovered={view.recovered}
        passed={view.passed}
        mistakes={progress.mistakes}
        next={nextLesson(mine, done.id)}
        saving={saving}
        onBack={leave}
        onDone={leave}
        onNext={(lesson) => {
          closeRun(ended)
          startLesson(lesson, origin)
        }}
      />
    )
  }

  const rowsOf = (level: Level): readonly UnitRow[] | null => {
    const module = mine.find((m) => m.level === level)
    return module === undefined ? null : unitRows(module, practice.gapsByLevel[module.id] ?? [], progress, caps)
  }

  if (view.kind === 'unit') {
    const rows = rowsOf(view.level) ?? []
    const row = rows.find((r): r is ReadyUnitRow => r.kind === 'ready' && r.unit.id === view.unitId)
    if (row === undefined) return <EmptyState icon="book-open" title={t('content.loadingTitle')} body={t('content.loadingBody')} action={{ label: t('path.back'), onPress: () => setView(LIST) }} />
    return <UnitScreen saving={saving} level={view.level} unitCount={rows.length} row={row} onBack={() => setView(LIST)} onOpenLesson={(lesson) => startLesson(lesson.lesson, view)} />
  }

  const offline = network?.kind === 'offline'
  const downloads = practice.downloads
  const trailing = (row: ReadyUnitRow): React.JSX.Element | null => {
    const ref = practice.unitRefs.find((u) => u.id === row.unit.id)
    if (downloads === null || ref === undefined) return null
    return <DownloadMark state={downloads.stateOf(ref)} onDownload={() => downloads.download([ref])} />
  }
  const tabs: readonly LevelTab[] = listed.map((entry): LevelTab => {
    const module = mine.find((m) => m.level === entry.level)
    const unreadable = practice.unreadableLevels.find((u) => u.level === entry.level)
    if (unreadable !== undefined) return { level: entry.level, caption: t(unreadable.reason === 'needs-newer-app' ? 'path.tabNewer' : 'path.tabBroken'), fraction: null }
    if (module === undefined) return { level: entry.level, caption: t('path.tabNone'), fraction: null }
    const here = (practice.gapsByLevel[module.id] ?? []).length
    // Offline, or with units left out, the picker says how many units are here; otherwise how far the level is.
    if (offline || here > 0) return { level: entry.level, caption: module.units.length === 0 ? t('path.tabNone') : plural(t, 'path.tabUnits', module.units.length), fraction: null }
    const share = levelPercent(module, entry.units, progress, caps)
    // A listed unit that is not on the phone cannot be counted: say how many units are here instead of a percent.
    if (share === null) return { level: entry.level, caption: plural(t, 'path.tabUnits', module.units.length), fraction: null }
    return { level: entry.level, caption: `${share}%`, fraction: share / 100 }
  })

  const selectedModule = mine.find((m) => m.level === selected)
  const unreadable = practice.unreadableLevels.find((u) => u.level === selected)
  const rows = rowsOf(selected)
  const body: PathBody =
    rows !== null && selectedModule !== undefined
      ? { kind: 'units', rows, target: continueTarget(rows), complete: levelHere(rows, listed.find((l) => l.level === selected)?.units ?? []), lessonTotal: listedLessons(selectedModule.units.reduce((sum, u) => sum + u.lessons.length, 0), listed.find((l) => l.level === selected)?.units.reduce((sum, u) => sum + u.lessons, 0)) }
      : unreadable !== undefined
        ? { kind: 'message', title: t(unreadable.reason === 'needs-newer-app' ? 'content.newerTitle' : 'content.unreadableTitle'), body: t(unreadable.reason === 'needs-newer-app' ? 'path.levelNewerBody' : 'path.levelBrokenBody', { level: selected }) }
        : { kind: 'message', title: t('content.loadingTitle'), body: t('path.levelNotLoaded', { level: selected }) }

  return (
    <PathScreen
      saving={saving}
      title={t('app.sections.lessons')}
      offline={offline}
      tabs={tabs}
      selected={selected}
      onSelect={(level) => {
        setChosen(level)
        setFilter('all')
      }}
      body={body}
      filter={filter}
      onFilter={setFilter}
      trailing={practice.downloads === null ? undefined : trailing}
      onOpenUnit={(row) => setView({ kind: 'unit', level: selected, unitId: row.unit.id })}
      onStart={(target) => startLesson(target.lesson.lesson, LIST)}
      placement={{ label: t('path.placementRow'), note: placementError ?? (progress.level === null ? t('learn.noLevel') : null), onPress: startPlacement }}
    />
  )
}

/** The lesson count the hub lists for the level, or what was read when the hub's count is not at hand. */
const listedLessons = (read: number, listed: number | undefined): number => Math.max(read, listed ?? 0)
