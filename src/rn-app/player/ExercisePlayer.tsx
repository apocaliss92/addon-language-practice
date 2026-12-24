import { useEffect, useState } from 'react'
import { KeyboardAvoidingView, Platform, View } from 'react-native'
import { ScreenToolbar } from '@dominevo/viewer-kit'
import type { Exercise, Language } from '../../shared/content-schema.js'
import type { LessonRecord } from '../../shared/progress.js'
import type { DeviceCapabilities } from '../capabilities.js'
import { openLesson } from '../model/lesson-open.js'
import { MAX_ASKS, attemptOf, currentExercise, goBack, progressOf, summarise, type Session, type SessionSummary, type Settled, type SkillGroup, type Step } from '../model/session.js'
import { mountFlow, passAndAdvance, settleAndAdvance, skipAndAdvance, type FlowEnds } from '../model/player-flow.js'
import { advanceStep, storeStep } from '../model/settle-step.js'
import type { SaveNotice } from '../model/save-notice.js'
import { Bar } from '../path/Bar.js'
import { useTheme } from '../theme.js'
import { useAppT } from '../use-t.js'
import { ExerciseStage } from './ExerciseStage.js'

export interface ExercisePlayerProps {
  readonly title: string
  readonly exercises: readonly Exercise[]
  /** The language the learner writes: typed answers are judged by its rules. */
  readonly language: Language
  /**
   * What the phone could do when the lesson was opened. Fixed for the sitting: what the phone answers later (a voice
   * installed, a permission changed) must not add or drop an exercise of a lesson already open.
   */
  readonly caps: DeviceCapabilities
  /** Called once, when no exercise is left to ask (a wrong one has been asked again first). */
  readonly onFinish: (summary: SessionSummary) => void
  /** Called as soon as an answer is checked, for the exercise that left (right, wrong, ungraded, skipped) and for a wrong first attempt still to be asked again. */
  readonly onSettled?: (settled: Settled) => void
  /** The stored run of a part-way lesson: what is done is not asked again, and a skip the learner made still holds. */
  readonly record?: LessonRecord
  readonly onExit: () => void
  /** Placement shows no right answer and asks nothing twice: the learner is being placed, not taught. */
  readonly silent?: boolean
  /** The lesson was finished before: every exercise can be passed over with "Next", which stores nothing. Never in a silent run. */
  readonly passable?: boolean
  /** The "Not saved" line, when an answer is not safely stored. */
  readonly saving?: SaveNotice | null
}

/**
 * One lesson's exercises, one at a time: answer, check, see the explanation, continue; a wrong one comes
 * back before the end. Exercises this device cannot do (no voice, no speech recognition) are never shown and never
 * stored. Every answer is stored as it is checked, so leaving at any point resumes at the next exercise.
 */
export function ExercisePlayer({ title, exercises, language, caps, onFinish, onSettled, record, onExit, silent = false, passable = false, saving = null }: ExercisePlayerProps): React.JSX.Element {
  const t = useAppT()
  const { spacing } = useTheme()
  const [opened] = useState(() => openLesson(exercises, record, caps, silent ? 1 : MAX_ASKS))
  const [session, setSession] = useState<Session>(opened.step.session)

  const ends: FlowEnds = { store: (one) => onSettled?.(one), advance: setSession, finish: (s) => onFinish(summarise(s)) }
  const store = (step: Step): void => storeStep(step, ends.store)
  const advance = (step: Step): void => advanceStep(step, ends)
  // A skip the learner made earlier in this run holds: its rest is stored now; a lesson with nothing left to ask ends at once.
  useEffect(() => {
    mountFlow(opened, ends)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const exercise = currentExercise(session)
  const { done, total } = progressOf(session)
  const skip = (group: SkillGroup): void => skipAndAdvance(session, group, ends)

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScreenToolbar title={title} subtitle={total === 0 ? undefined : t('player.progress', { n: Math.min(total, done + 1), total })} onBack={onExit} />
      <View style={{ paddingHorizontal: spacing.xl, paddingTop: spacing.lg }}>
        <Bar fraction={total === 0 ? 0 : done / total} />
      </View>
      {exercise === null ? null : (
        <ExerciseStage key={`${exercise.id}:${attemptOf(session, exercise.id)}`} exercise={exercise} session={session} language={language} seed={`${title}:${attemptOf(session, exercise.id)}`} silent={silent} saving={saving} onStore={store} onAdvance={advance} onSettle={(step) => settleAndAdvance(step, ends)} onSkip={skip} pass={passable && !silent ? { onNext: () => passAndAdvance(session, ends), onBack: session.back.length === 0 ? null : () => setSession(goBack(session)) } : null} />
      )}
    </KeyboardAvoidingView>
  )
}
