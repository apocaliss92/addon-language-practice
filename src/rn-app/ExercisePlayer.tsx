import { useMemo, useState } from 'react'
import { Text, TextInput, View } from 'react-native'
import { KitScreenScroll, ScreenToolbar, useKitTheme } from '@dominevo/viewer-kit'
import type { Exercise } from '../shared/content-schema.js'
import { DEVICE_CAPABILITIES } from './capabilities.js'
import { expectedAnswer, gradeExercise, type Answer } from './model/grade.js'
import { ActionButton, Bar, Note, OptionRow, WordChip, type OptionState } from './ui.js'
import { useAppT } from './use-t.js'

export interface ExercisePlayerProps {
  readonly title: string
  readonly exercises: readonly Exercise[]
  /** Called once, after the last exercise, with the right/wrong of each in order. */
  readonly onFinish: (results: readonly boolean[]) => void
  readonly onExit: () => void
  /** Placement shows no right answer: the learner is being placed, not taught. */
  readonly silent?: boolean
}

/** What the learner has entered so far for the current exercise. */
interface Draft {
  readonly index: number | null
  readonly text: string
  /** Indices into the exercise's `words`, in the order tapped. */
  readonly built: readonly number[]
  readonly said: boolean
}

const EMPTY_DRAFT: Draft = { index: null, text: '', built: [], said: false }

function answerOf(exercise: Exercise, draft: Draft): Answer | null {
  switch (exercise.type) {
    case 'choice':
      return draft.index === null ? null : { kind: 'index', value: draft.index }
    case 'fill':
    case 'translate':
    case 'listening':
      return draft.text.trim() === '' ? null : { kind: 'text', value: draft.text }
    case 'reorder':
      return draft.built.length === 0 ? null : { kind: 'words', value: draft.built.map((i) => exercise.words[i] ?? '') }
    case 'pronunciation':
      return draft.said ? { kind: 'done' } : null
  }
}

/** One lesson's exercises, one at a time: answer, check, see the right answer when wrong, continue. */
export function ExercisePlayer({ title, exercises, onFinish, onExit, silent = false }: ExercisePlayerProps): React.JSX.Element {
  const t = useAppT()
  const { colors, radius, spacing, typography } = useKitTheme()
  const [position, setPosition] = useState(0)
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT)
  const [checked, setChecked] = useState<boolean | null>(null)
  const [results, setResults] = useState<readonly boolean[]>([])

  const exercise = exercises[position]
  const answer = useMemo(() => (exercise === undefined ? null : answerOf(exercise, draft)), [exercise, draft])
  if (exercise === undefined) return <ScreenToolbar title={title} onBack={onExit} />

  const check = (): void => {
    if (answer === null) return
    const correct = gradeExercise(exercise, answer)
    if (silent) {
      advance([...results, correct])
      return
    }
    setChecked(correct)
    setResults([...results, correct])
  }
  const advance = (all: readonly boolean[]): void => {
    if (position + 1 >= exercises.length) {
      onFinish(all)
      return
    }
    setResults(all)
    setPosition(position + 1)
    setDraft(EMPTY_DRAFT)
    setChecked(null)
  }

  const optionState = (i: number): OptionState => {
    if (exercise.type !== 'choice') return 'idle'
    if (checked === null) return draft.index === i ? 'selected' : 'idle'
    if (i === exercise.answer) return 'right'
    return draft.index === i ? 'wrong' : 'idle'
  }

  return (
    <View style={{ flex: 1 }}>
      <ScreenToolbar title={title} subtitle={t('player.progress', { n: position + 1, total: exercises.length })} onBack={onExit} />
      <KitScreenScroll contentContainerStyle={{ padding: spacing.xl, gap: spacing.xl }} keyboardShouldPersistTaps="handled">
        <Bar fraction={position / exercises.length} />
        <Text style={{ color: colors.foregroundSubtle, fontSize: typography.size.sm }}>{t(`player.kind.${exercise.type}`)}</Text>
        <Text style={{ color: colors.foreground, fontSize: typography.size.lg + 6, fontWeight: typography.weight.medium }}>{promptOf(exercise, t)}</Text>

        {exercise.type === 'choice' ? (
          <View style={{ gap: spacing.lg }}>
            {exercise.options.map((option, i) => (
              <OptionRow key={option} label={option} state={optionState(i)} disabled={checked !== null} onPress={() => setDraft({ ...draft, index: i })} />
            ))}
          </View>
        ) : null}

        {exercise.type === 'fill' || exercise.type === 'translate' || exercise.type === 'listening' ? (
          <View style={{ gap: spacing.md }}>
            {exercise.type === 'listening' && !DEVICE_CAPABILITIES.speak ? <Note>{t('player.listeningNoAudio')}</Note> : null}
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
      </KitScreenScroll>

      <View
        style={{
          padding: spacing.xl,
          gap: spacing.lg,
          borderTopWidth: 1,
          borderTopColor: colors.border,
          backgroundColor: checked === null ? colors.backgroundElevated : checked ? colors.successFill : colors.dangerFill,
        }}
      >
        {checked !== null ? (
          <Text style={{ color: checked ? colors.successOn : colors.dangerOn, fontSize: typography.size.lg, fontWeight: typography.weight.medium }}>
            {checked ? t('player.correct') : t('player.answerWas', { answer: expectedAnswer(exercise) })}
          </Text>
        ) : null}
        {checked === null ? (
          <ActionButton label={t('player.check')} disabled={answer === null} onPress={check} />
        ) : (
          <ActionButton label={t(position + 1 >= exercises.length ? 'player.finish' : 'player.continue')} tone={checked ? 'primary' : 'neutral'} onPress={() => advance(results)} />
        )}
      </View>
    </View>
  )
}

function promptOf(exercise: Exercise, t: ReturnType<typeof useAppT>): string {
  switch (exercise.type) {
    case 'choice':
    case 'fill':
    case 'translate':
    case 'reorder':
      return exercise.prompt
    case 'listening':
      return DEVICE_CAPABILITIES.speak ? t('player.listenPrompt') : exercise.spoken
    case 'pronunciation':
      return `${exercise.phrase}\n${exercise.meaning}`
  }
}
