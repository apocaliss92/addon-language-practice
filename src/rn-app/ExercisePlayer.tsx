import { useEffect, useMemo, useState } from 'react'
import { Text, TextInput, View } from 'react-native'
import { KitScreenScroll, ScreenToolbar, useKitTheme } from '@dominevo/viewer-kit'
import type { Exercise, Gender, Language } from '../shared/content-schema.js'
import { profileOf } from '../shared/languages/index.js'
import { DEVICE_CAPABILITIES } from './capabilities.js'
import { choiceOrder } from './model/choice-order.js'
import { checkAnswer } from './model/check-answer.js'
import { expectedAnswer, isPlayable, optionsOf, type Answer, type Graded } from './model/grade.js'
import { attemptOf, currentExercise, groupOf, isOver, recordResult, skipCurrent, skipGroup, startSession, summarise, type Session, type SessionSummary, type SkillGroup, type Settled, type Step } from './model/session.js'
import { ActionButton, Bar, Note, OptionRow, WordChip, type OptionState } from './ui.js'
import { useAppT } from './use-t.js'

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
}

/** What the learner has entered so far for the current exercise. */
interface Draft {
  readonly index: number | null
  readonly gender: Gender | null
  readonly text: string
  /** Indices into the exercise's `words`, in the order tapped. */
  readonly built: readonly number[]
  readonly said: boolean
}

const EMPTY_DRAFT: Draft = { index: null, gender: null, text: '', built: [], said: false }

/** An answer was checked: how it was judged, and the session as it will be when the learner continues. */
interface Checked {
  readonly graded: Graded
  readonly step: Step
}

function answerOf(exercise: Exercise, draft: Draft): Answer | null {
  switch (exercise.type) {
    case 'choice':
    case 'listening':
    case 'idiom-meaning':
      return draft.index === null ? null : { kind: 'index', value: draft.index }
    case 'fill':
    case 'translate':
    case 'dictation':
    case 'idiom-complete':
      return draft.text.trim() === '' ? null : { kind: 'text', value: draft.text }
    case 'reorder':
      return draft.built.length === 0 ? null : { kind: 'words', value: draft.built.map((i) => exercise.words[i] ?? '') }
    case 'gender':
      return draft.gender === null ? null : { kind: 'gender', value: draft.gender }
    case 'pronunciation':
      return draft.said ? { kind: 'done' } : null
    case 'match':
    case 'reading':
      return null
  }
}

const isGood = (graded: Graded): boolean => graded.grade === 'right' || graded.grade === 'right-note' || graded.grade === 'ungraded'

/** One lesson's exercises, one at a time: answer, check, see the right answer when wrong, continue. */
export function ExercisePlayer({ title, exercises, language, onFinish, onSettled, doneIds, onExit, silent = false }: ExercisePlayerProps): React.JSX.Element {
  const t = useAppT()
  const { colors, radius, spacing, typography } = useKitTheme()
  const [session, setSession] = useState<Session>(() => startSession(exercises, doneIds, silent ? 1 : undefined))
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT)
  const [checked, setChecked] = useState<Checked | null>(null)

  const exercise = currentExercise(session)
  const answer = useMemo(() => (exercise === null ? null : answerOf(exercise, draft)), [exercise, draft])
  // The options of a choice are shown shuffled, differently on each attempt of the same exercise.
  const order = useMemo(() => (exercise === null ? [] : choiceOrder(exercise, `${title}:${attemptOf(session, exercise.id)}`)), [exercise, session, title])

  const settle = (step: Step): void => {
    for (const one of step.settled) onSettled?.(one)
    setSession(step.session)
    setDraft(EMPTY_DRAFT)
    setChecked(null)
    if (isOver(step.session)) onFinish(summarise(step.session))
  }
  // An exercise type this screen cannot ask is skipped, not left on screen with nothing to answer.
  const unplayable = exercise !== null && !isPlayable(exercise)
  useEffect(() => {
    if (unplayable) settle(skipCurrent(session))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unplayable, session])
  if (exercise === null || unplayable) return <ScreenToolbar title={title} onBack={onExit} />
  const check = (): void => {
    if (answer === null) return
    const graded = checkAnswer(exercise, answer, language)
    const step = recordResult(session, graded.grade)
    if (silent) settle(step)
    else setChecked({ graded, step })
  }
  const skip = (group: SkillGroup): void => settle(skipGroup(session, group))

  const options = optionsOf(exercise)
  const optionState = (i: number): OptionState => {
    if (exercise.type !== 'choice' && exercise.type !== 'listening' && exercise.type !== 'idiom-meaning') return 'idle'
    if (checked === null) return draft.index === i ? 'selected' : 'idle'
    if (i === exercise.answer) return 'right'
    return draft.index === i ? 'wrong' : 'idle'
  }
  const genders = profileOf(language).genders
  const genderState = (gender: Gender): OptionState => {
    if (exercise.type !== 'gender') return 'idle'
    if (checked === null) return draft.gender === gender ? 'selected' : 'idle'
    if (gender === exercise.answer || gender === exercise.alsoAnswer) return 'right'
    return draft.gender === gender ? 'wrong' : 'idle'
  }
  const group = groupOf(exercise)
  const last = checked !== null && isOver(checked.step.session)
  const position = Math.min(exercises.length, exercises.length - session.queue.length + 1)

  return (
    <View style={{ flex: 1 }}>
      <ScreenToolbar title={title} subtitle={t('player.progress', { n: position, total: exercises.length })} onBack={onExit} />
      <KitScreenScroll contentContainerStyle={{ padding: spacing.xl, gap: spacing.xl }} keyboardShouldPersistTaps="handled">
        <Bar fraction={(position - 1) / exercises.length} />
        <Text style={{ color: colors.foregroundSubtle, fontSize: typography.size.sm }}>{t(`player.kind.${exercise.type}`)}</Text>
        <Text style={{ color: colors.foreground, fontSize: typography.size.lg + 6, fontWeight: typography.weight.medium }}>{promptOf(exercise, t)}</Text>

        {options !== null ? (
          <View style={{ gap: spacing.lg }}>
            {exercise.type === 'listening' && !DEVICE_CAPABILITIES.speak ? <Note>{t('player.listeningNoAudio')}</Note> : null}
            {order.map((i) => (
              <OptionRow key={options[i]} label={options[i] ?? ''} state={optionState(i)} disabled={checked !== null} onPress={() => setDraft({ ...draft, index: i })} />
            ))}
          </View>
        ) : null}

        {exercise.type === 'gender' ? (
          <View style={{ gap: spacing.lg }}>
            {genders.map((entry) => (
              <OptionRow key={entry.gender} label={entry.article ?? entry.gender} state={genderState(entry.gender)} disabled={checked !== null} onPress={() => setDraft({ ...draft, gender: entry.gender })} />
            ))}
          </View>
        ) : null}

        {exercise.type === 'fill' || exercise.type === 'translate' || exercise.type === 'dictation' || exercise.type === 'idiom-complete' ? (
          <View style={{ gap: spacing.md }}>
            {exercise.type === 'dictation' && !DEVICE_CAPABILITIES.speak ? <Note>{t('player.listeningNoAudio')}</Note> : null}
            <TextInput
              value={draft.text}
              onChangeText={(text) => setDraft({ ...draft, text })}
              editable={checked === null}
              autoCorrect={false}
              autoCapitalize="none"
              placeholder={t('player.typeAnswer')}
              placeholderTextColor={colors.foregroundDisabled}
              multiline={exercise.type === 'translate'}
              style={{
                color: colors.foreground,
                fontSize: typography.size.lg,
                padding: spacing.lg,
                minHeight: exercise.type === 'translate' ? 110 : 48,
                borderWidth: 1,
                borderColor: colors.primary,
                backgroundColor: colors.surface,
                borderRadius: radius.xl,
              }}
            />
          </View>
        ) : null}

        {exercise.type === 'reorder' ? (
          <View style={{ gap: spacing.xl }}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, minHeight: 56, borderBottomWidth: 1, borderBottomColor: colors.border, paddingBottom: spacing.md }}>
              {draft.built.map((wordIndex, slot) => (
                <WordChip
                  key={`${slot}-${wordIndex}`}
                  label={exercise.words[wordIndex] ?? ''}
                  disabled={checked !== null}
                  onPress={() => setDraft({ ...draft, built: draft.built.filter((_, s) => s !== slot) })}
                />
              ))}
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md }}>
              {exercise.words.map((word, i) => (
                <WordChip
                  key={`${word}-${i}`}
                  label={word}
                  ghost={draft.built.includes(i)}
                  disabled={checked !== null}
                  onPress={() => setDraft({ ...draft, built: [...draft.built, i] })}
                />
              ))}
            </View>
          </View>
        ) : null}

        {exercise.type === 'pronunciation' ? (
          <View style={{ gap: spacing.lg }}>
            {!DEVICE_CAPABILITIES.recognise ? <Note>{t('player.pronunciationNoMic')}</Note> : null}
            <OptionRow label={t('player.saidIt')} state={draft.said ? 'selected' : 'idle'} disabled={checked !== null} onPress={() => setDraft({ ...draft, said: !draft.said })} />
          </View>
        ) : null}

        {group !== null && checked === null ? (
          <ActionButton label={t(`player.skip.${group}`)} tone="neutral" onPress={() => skip(group)} />
        ) : null}
      </KitScreenScroll>

      <View
        style={{
          padding: spacing.xl,
          gap: spacing.lg,
          borderTopWidth: 1,
          borderTopColor: colors.border,
          backgroundColor: checked === null ? colors.backgroundElevated : isGood(checked.graded) ? colors.successFill : colors.dangerFill,
        }}
      >
        {checked !== null ? (
          <Text style={{ color: isGood(checked.graded) ? colors.successOn : colors.dangerOn, fontSize: typography.size.lg, fontWeight: typography.weight.medium }}>
            {feedbackOf(checked.graded, exercise, t)}
          </Text>
        ) : null}
        {checked === null ? (
          <ActionButton label={t('player.check')} disabled={answer === null} onPress={check} />
        ) : (
          <ActionButton label={t(last ? 'player.finish' : 'player.continue')} tone={isGood(checked.graded) ? 'primary' : 'neutral'} onPress={() => settle(checked.step)} />
        )}
      </View>
    </View>
  )
}

function feedbackOf(graded: Graded, exercise: Exercise, t: ReturnType<typeof useAppT>): string {
  const answer = expectedAnswer(exercise)
  switch (graded.grade) {
    case 'right':
      return t('player.correct')
    case 'right-note':
      return t(`player.note.${graded.note ?? 'accent'}`, { answer })
    case 'almost':
      return t('player.almost', { answer })
    case 'ungraded':
      return t('player.ungraded')
    case 'wrong':
      return t('player.answerWas', { answer })
  }
}

function promptOf(exercise: Exercise, t: ReturnType<typeof useAppT>): string {
  switch (exercise.type) {
    case 'choice':
    case 'fill':
    case 'translate':
    case 'reorder':
    case 'idiom-complete':
      return exercise.prompt
    // The sentence is not shown before the answer: this is a listening exercise.
    case 'listening':
      return t('player.listenPick')
    case 'dictation':
      return t('player.listenPrompt')
    case 'pronunciation':
      return `${exercise.phrase}\n${exercise.meaning}`
    case 'gender':
      return t('player.genderPrompt', { noun: exercise.noun })
    case 'idiom-meaning':
      return exercise.idiom
    case 'match':
    case 'reading':
      return ''
  }
}
