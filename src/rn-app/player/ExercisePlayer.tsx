import { useEffect, useState } from 'react'
import { KeyboardAvoidingView, Platform, View } from 'react-native'
import { ScreenToolbar } from '@dominevo/viewer-kit'
import type { Exercise, Language } from '../../shared/content-schema.js'
import { DEVICE_CAPABILITIES } from '../capabilities.js'
import { MAX_ASKS, attemptOf, currentExercise, isOver, progressOf, settleHidden, skipGroup, startSession, summarise, type Session, type SessionSummary, type Settled, type SkillGroup, type Step } from '../model/session.js'
import { isShown } from '../model/shown.js'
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
  /** Called once, when no exercise is left to ask (a wrong one has been asked again first). */
  readonly onFinish: (summary: SessionSummary) => void
  /** Called as each exercise leaves for good: answered (right, wrong or ungraded) or skipped. */
  readonly onSettled?: (settled: Settled) => void
  /** The exercises of a part-way lesson that are already done: they are not asked again. */
  readonly doneIds?: readonly string[]
  readonly onExit: () => void
  /** Placement shows no right answer and asks nothing twice: the learner is being placed, not taught. */
  readonly silent?: boolean
  /** The "Not saved" line, when an answer is not safely stored. */
  readonly saving?: SaveNotice | null
}

/**
 * One lesson's exercises, one at a time: answer, check, see the explanation, continue; a wrong one comes
 * back before the end. Exercises this device cannot do (speech is not released) are settled as skipped and
 * never shown. Leaving keeps every settled exercise (the caller stores each as it leaves), so the lesson
 * resumes at the next one.
 */
export function ExercisePlayer({ title, exercises, language, onFinish, onSettled, doneIds, onExit, silent = false, saving = null }: ExercisePlayerProps): React.JSX.Element {
  const t = useAppT()
  const { spacing } = useTheme()
  const [session, setSession] = useState<Session>(() => startSession(exercises, doneIds, silent ? 1 : MAX_ASKS, (e) => isShown(e, DEVICE_CAPABILITIES)))

  const settle = (step: Step): void => {
    for (const one of step.settled) onSettled?.(one)
    setSession(step.session)
    if (isOver(step.session)) onFinish(summarise(step.session))
  }
  // What the device does not show leaves the queue first, once, before anything is asked.
  useEffect(() => {
    if (session.queue.some((id) => session.hidden.includes(id))) settle(settleHidden(session))
    else if (isOver(session)) onFinish(summarise(session))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const exercise = currentExercise(session)
  const { done, total } = progressOf(session)
  const skip = (group: SkillGroup): void => settle(skipGroup(session, group))
  // Between the first render and the effect that settles them, a hidden exercise is never drawn.
  const hiddenNow = exercise !== null && session.hidden.includes(exercise.id)

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScreenToolbar title={title} subtitle={t('player.progress', { n: Math.min(total, done + 1), total })} onBack={onExit} />
      <View style={{ paddingHorizontal: spacing.xl, paddingTop: spacing.lg }}>
        <Bar fraction={total === 0 ? 0 : done / total} />
      </View>
      {exercise === null || hiddenNow ? null : (
        <ExerciseStage key={`${exercise.id}:${attemptOf(session, exercise.id)}`} exercise={exercise} session={session} language={language} seed={`${title}:${attemptOf(session, exercise.id)}`} silent={silent} saving={saving} onSettle={settle} onSkip={skip} />
      )}
    </KeyboardAvoidingView>
  )
}
