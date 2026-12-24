import { useMemo, useRef, useState } from 'react'
import { Text, View } from 'react-native'
import { KitScreenScroll } from '@dominevo/viewer-kit'
import { Button } from '../kit.js'
import type { Exercise, Language } from '../../shared/content-schema.js'
import { formKindOf } from '../../shared/forms/form-cards.js'
import { letterTilesOf } from '../model/answer-letters.js'
import { checkStep } from '../model/check-answer.js'
import { shuffledOrder } from '../../shared/shuffle.js'
import { choiceOrder } from '../model/choice-order.js'
import { answerOf, emptyDraft, type Draft } from '../model/draft.js'
import { feedbackOf, type Feedback } from '../model/feedback.js'
import { optionsOf, rightIndexOf, type Answer } from '../model/grade.js'
import { answerSpeechOf, promptSpeechOf } from '../model/voice/listen-text.js'
import { speechTextOf } from '../model/voice/speech-text.js'
import { groupOf, type Session, type SkillGroup, type Step } from '../model/session.js'
import { continueOnce } from '../model/settle-step.js'
import type { SaveNotice } from '../model/save-notice.js'
import { SaveNoticeLine } from '../path/SaveNoticeLine.js'
import { Notice } from '../path/Notice.js'
import { useTheme } from '../theme.js'
import { useAppT } from '../use-t.js'
import { ListenLine } from '../voice/ListenButton.js'
import { useLearned } from '../voice/use-learned.js'
import { FeedbackPanel } from './FeedbackPanel.js'
import { PluralPrompt, pluralNounOf } from './FormPrompt.js'
import { GenderBody } from './GenderBody.js'
import { ListenBody } from './ListenBody.js'
import { SpeakBody } from './SpeakBody.js'
import { MatchBody } from './MatchBody.js'
import { PickBody } from './PickBody.js'
import { promptOf } from './prompt.js'
import { ReadingBody } from './ReadingBody.js'
import { PassButtons, type PassActions } from './PassButtons.js'
import { ReorderBody } from './ReorderBody.js'
import { TextBody } from './TextBody.js'

export interface ExerciseStageProps {
  readonly exercise: Exercise
  readonly session: Session
  /** The language the learner writes: typed answers are judged by its rules. */
  readonly language: Language
  /** The seed of the shuffles: an exercise asked again is shown in another order. */
  readonly seed: string
  readonly silent: boolean
  readonly saving: SaveNotice | null
  /** Store what the step settled; called as soon as the answer is checked. */
  readonly onStore: (step: Step) => void
  /** Move on: the next exercise, or the end. */
  readonly onAdvance: (step: Step) => void
  /** Store and move on in one go (a silent run): the move happens even if the store fails. */
  readonly onSettle: (step: Step) => void
  readonly onSkip: (group: SkillGroup) => void
  /** A lesson already done: go on without answering, and back to the one just passed over. Null or absent where every exercise is to be answered. */
  readonly pass?: PassActions | null
}

/** What was checked: how it was judged, what the panel says, and the session as it will be after Continue. */
interface Checked {
  readonly feedback: Feedback
  readonly step: Step
}

/** One exercise: its answer area, the Check button, the panel after it, and the skip when the exercise is one a learner may skip. Keyed by exercise and attempt, so the draft starts empty each time. */
export function ExerciseStage({ exercise, session, language, seed, silent, saving, onStore, onAdvance, onSettle, onSkip, pass = null }: ExerciseStageProps): React.JSX.Element {
  const t = useAppT()
  const { colors, spacing, typography } = useTheme()
  const [draft, setDraft] = useState<Draft>(() => emptyDraft(exercise))
  const [checked, setChecked] = useState<Checked | null>(null)
  const answer = answerOf(exercise, draft)
  const locked = checked !== null
  const options = optionsOf(exercise)
  const order = useMemo(() => choiceOrder(exercise, seed), [exercise, seed])
  // The letters under a typed answer: mixed once for this showing, never again while the learner types.
  const letters = useMemo(() => letterTilesOf(exercise, language, seed), [exercise, language, seed])
  const rightOrder = useMemo(() => (exercise.type === 'match' ? shuffledOrder(exercise.pairs.length, `${exercise.id}:${seed}`) : []), [exercise, seed])
  const group = groupOf(exercise)
  const spoken = speechTextOf(exercise)
  // What may be heard now: the text on screen whose sound gives nothing away. The right form is heard only once the answer is checked.
  const heard = promptSpeechOf(exercise)
  const { itemOf } = useLearned()
  const plural = pluralNounOf(exercise, itemOf)

  const checkAnswer = (given: Answer): void => {
    if (locked) return
    const { graded, step } = checkStep(exercise, session, given, language)
    if (silent) {
      onSettle(step)
      return
    }
    setChecked({ feedback: feedbackOf(graded, exercise, step.settled.length === 0, (gender) => t(`gender.${gender}`)), step })
    onStore(step)
  }
  const check = (): void => {
    if (answer !== null) checkAnswer(answer)
  }
  // Continue acts once: a second tap before the next exercise replaces this one does nothing.
  const latest = useRef(onAdvance)
  latest.current = onAdvance
  const advance = useMemo(() => continueOnce((): ((step: Step) => void) => latest.current), [])

  const promptStyle = { color: colors.foreground, fontSize: exercise.type === 'reading' ? typography.size.xl : typography.size.xxl, fontWeight: exercise.type === 'reading' ? typography.weight.regular : typography.weight.bold } as const
  const waiting = exercise.type === 'match' && draft.match.pending !== null ? exercise.pairs[draft.match.pending]?.left : undefined
  const checkLabel = waiting === undefined ? t('player.check') : t('player.matchTapMeaning', { word: waiting })

  return (
    <>
      <KitScreenScroll contentContainerStyle={{ padding: spacing.xl, gap: spacing.xl }} keyboardShouldPersistTaps="handled">
        <SaveNoticeLine notice={saving} />
        {session.skipped.map((skipped) => (
          <Notice key={skipped} icon="mic-off" text={t(`player.skipped.${skipped}`)} testID={`skipped-${skipped}`} />
        ))}
        <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.lg, fontWeight: typography.weight.medium }}>{t(formKindOf(exercise.id) === null ? `player.kind.${exercise.type}` : 'player.kind.form')}</Text>
        {exercise.type === 'match' ? null : plural !== null ? (
          <PluralPrompt prompt={promptOf(exercise, t)} noun={plural} language={language} />
        ) : heard === null ? (
          <Text style={promptStyle}>{promptOf(exercise, t)}</Text>
        ) : (
          <ListenLine text={heard} place={`exercise.${exercise.type}`} top={exercise.type === 'reading'} testID="prompt-play">
            <Text style={promptStyle}>{promptOf(exercise, t)}</Text>
          </ListenLine>
        )}
        {exercise.gloss === undefined ? null : <Text testID="prompt-gloss" style={{ color: colors.foregroundMuted, fontSize: typography.size.xl }}>{exercise.gloss}</Text>}

        {options !== null && exercise.type !== 'reading' ? (
          <PickBody options={options} order={order} picked={draft.index} answer={checked === null ? null : rightIndexOf(exercise)} onPick={(index) => setDraft({ ...draft, index })} />
        ) : null}
        {exercise.type === 'gender' ? (
          <GenderBody language={language} picked={draft.gender} right={checked === null ? null : [exercise.answer, ...(exercise.alsoAnswer === undefined ? [] : [exercise.alsoAnswer])]} onPick={(gender) => setDraft({ ...draft, gender })} />
        ) : null}
        {exercise.type === 'fill' || exercise.type === 'translate' || exercise.type === 'dictation' || exercise.type === 'idiom-complete' ? (
          <TextBody value={draft.text} locked={locked} tall={exercise.type === 'translate'} letters={letters} onChange={(text) => setDraft({ ...draft, text })} onSubmit={check} />
        ) : null}
        {exercise.type === 'reorder' ? <ReorderBody words={exercise.words} built={draft.built} locked={locked} onChange={(built) => setDraft({ ...draft, built })} /> : null}
        {exercise.type === 'match' ? <MatchBody pairs={exercise.pairs} state={draft.match} rightOrder={rightOrder} checked={locked} onChange={(match) => setDraft({ ...draft, match })} /> : null}
        {exercise.type === 'reading' ? (
          <ReadingBody exercise={exercise} picks={draft.picks} checked={locked} onPick={(q, option) => setDraft({ ...draft, picks: draft.picks.map((p, i) => (i === q ? option : p)) })} />
        ) : null}
        {(exercise.type === 'listening' || exercise.type === 'dictation') && spoken !== null ? <ListenBody text={spoken} checked={locked} /> : null}
        {exercise.type === 'pronunciation' && spoken !== null ? (
          <SpeakBody
            exerciseId={exercise.id}
            phrase={spoken}
            language={language}
            locked={locked}
            // Every word understood is the answer at once; a partly understood try waits for the learner's "that is fine".
            onHeard={(complete) => (complete ? checkAnswer({ kind: 'spoken', complete }) : setDraft({ ...draft, spoken: { complete } }))}
            onAccept={() => checkAnswer({ kind: 'spoken', complete: false })}
          />
        ) : null}
      </KitScreenScroll>

      <View style={{ padding: spacing.xl, gap: spacing.lg, borderTopWidth: checked === null ? 1 : 2, borderTopColor: checked === null ? colors.border : checked.feedback.tone === 'good' ? colors.success : colors.danger, backgroundColor: colors.backgroundElevated }}>
        {checked === null ? null : <FeedbackPanel feedback={checked.feedback} speech={answerSpeechOf(exercise, language, itemOf)} />}
        {checked === null ? (
          exercise.type === 'pronunciation' ? null : <Button label={checkLabel} size="lg" disabled={answer === null} onPress={check} testID="check" />
        ) : (
          <Button label={t('player.continue')} size="lg" onPress={() => advance(checked.step)} testID="continue" />
        )}
        {pass === null || checked !== null ? null : <PassButtons {...pass} />}
        {group !== null && checked === null ? <Button label={t(`player.skip.${group}`)} kind="secondary" onPress={() => onSkip(group)} testID={`skip-${group}`} /> : null}
      </View>
    </>
  )
}
