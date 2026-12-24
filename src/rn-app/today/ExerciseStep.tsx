import { useMemo } from 'react'
import { KeyboardAvoidingView, Platform } from 'react-native'
import { currentExercise, skipGroup, startSession, type Outcome, type SkillGroup, type Step } from '../model/session.js'
import type { Exercise, Language } from '../../shared/content-schema.js'
import type { SaveNotice } from '../model/save-notice.js'
import { ExerciseStage } from '../player/ExerciseStage.js'

export interface ExerciseStepProps {
  readonly exercise: Exercise
  readonly language: Language
  readonly seed: string
  readonly saving: SaveNotice | null
  /** The answer was checked (or the exercise skipped): its outcome, as soon as it is known, so leaving after it loses nothing. */
  readonly onOutcome: (outcome: Outcome, shown: string | null) => void
  /** The learner pressed Continue, or skipped: on to the next turn. */
  readonly onNext: () => void
  readonly onSkipGroup: (group: SkillGroup) => void
}

/**
 * One exercise of the review, in the lesson player's own body and feedback. It is a session of one ask: a wrong answer
 * is settled as wrong and the review moves on (the mistake comes back in a later review, not in this one).
 */
export function ExerciseStep({ exercise, language, seed, saving, onOutcome, onNext, onSkipGroup }: ExerciseStepProps): React.JSX.Element | null {
  const session = useMemo(() => startSession([exercise], [], 1), [exercise])
  const store = (step: Step): void => {
    const first = step.settled[0]
    if (first !== undefined) onOutcome(first.outcome, first.shown ?? null)
  }
  const storeAndNext = (step: Step): void => {
    store(step)
    onNext()
  }
  const skip = (group: SkillGroup): void => {
    onSkipGroup(group)
    store(skipGroup(session, group))
    onNext()
  }
  if (currentExercise(session) === null) return null
  // As in the lesson player: with the keyboard up, the Check button stays above it.
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ExerciseStage exercise={exercise} session={session} language={language} seed={seed} silent={false} saving={saving} onStore={store} onAdvance={onNext} onSettle={storeAndNext} onSkip={skip} />
    </KeyboardAvoidingView>
  )
}
