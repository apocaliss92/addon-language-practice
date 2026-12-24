import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * The screens here are drawn by the host and there is no renderer in this suite, so what a screen hands to the model
 * behind it is pinned on its source: each line below is a wire that, cut, was a bug the logic specs cannot see.
 */
const source = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8')

describe('the spoken exercise is tied to its listening guard', () => {
  const speak = source('../player/SpeakBody.tsx')
  it('opens the guard for the exercise on screen and closes it, cancelling the microphone only when a try was waiting', () => {
    expect(speak).toContain('current.open(exerciseId)')
    expect(speak).toMatch(/if \(current\.close\(\)\) cancelListening\(\)/)
    expect(speak).toMatch(/\}, \[exerciseId, cancelListening\]\)/)
  })
  it('takes the ticket before it uses what the phone heard', () => {
    const begin = speak.indexOf('guard.current.begin()')
    const take = speak.indexOf('if (!guard.current.take(ticket)) return')
    const heard = speak.indexOf('onHeard(')
    expect(begin).toBeGreaterThan(-1)
    expect(take).toBeGreaterThan(begin)
    expect(heard).toBeGreaterThan(take)
  })
  it('is given the id of the exercise by the stage, so another exercise never reuses a stale try', () => {
    expect(source('../player/ExerciseStage.tsx')).toMatch(/<SpeakBody\s+exerciseId=\{exercise\.id\}/)
  })
})

describe('the extra lesson waits for the phone', () => {
  it('draws the player only after voice.settled', () => {
    const extra = source('../extra-lesson.tsx')
    const wait = extra.indexOf('if (!voice.settled)')
    const player = extra.indexOf('<ExercisePlayer')
    expect(wait).toBeGreaterThan(-1)
    expect(player).toBeGreaterThan(wait)
  })
})

describe('the errors screen asks for the spine and shows its failure', () => {
  const errors = source('../review/ErrorsScreen.tsx')
  it('reads the spine with its failure and retry, and offers the retry', () => {
    expect(errors).toContain('useGrammarSpine()')
    expect(errors).toContain('onPress={retrySpine}')
    expect(errors).toContain("t('errors.spineFailed')")
  })
  it('hands the labels to the topics', () => {
    expect(errors).toMatch(/lessons: lessonFactsOf\(modules\),\s+spine,/)
  })
})

describe('the course picker never waits for a voice nobody asked for', () => {
  it('derives settled from the tag too', () => {
    expect(source('../voice.tsx')).toContain('isVoiceSettled(tag, status)')
  })
})

describe('the first-day and empty Today screens carry the tab name', () => {
  const today = source('../today/TodayScreen.tsx')
  it('wraps both empty states in the Today header', () => {
    expect(today).toContain("title={t('app.sections.today')}")
    expect(today.match(/<TodayFrame>/g)?.length).toBe(2)
  })
})

describe('the voice screen says "no speech" once', () => {
  it('has no note card repeating the subtitle', () => {
    expect(source('../voice/VoiceScreen.tsx')).not.toContain('voice.body.no-speech')
  })
})

// The dictionary's rules (the false-friend warning after the answer only, the removal on the full page only and
// after a confirmation, the credit where the source's data is shown, the phone answering while offline, the
// dictionary words in the daily plan) are tested as behaviour, on the functions the components draw from:
// `model/dictionary/__tests__/view.spec.ts`, `word-state.spec.ts`, `search.spec.ts` and `review-cards.spec.ts`.
// This suite runs in node with no renderer (no react-native, no DOM), so that a component draws what those
// functions return is checked on the screenshots, not here.

describe('the letters under a typed answer', () => {
  const stage = source('../player/ExerciseStage.tsx')
  const body = source('../player/TextBody.tsx')
  it('are mixed once per showing, from the exercise and the seed, and handed to the field', () => {
    expect(stage).toContain('useMemo(() => letterTilesOf(exercise, language, seed), [exercise, language, seed])')
    expect(stage).toMatch(/<TextBody [^>]*letters=\{letters\}/)
  })
  it('are dimmed from the text itself, with no state of their own', () => {
    expect(body).toContain('usedTiles(value, letters.tiles)')
    expect(body).not.toContain('useState')
  })
  it('write from the text the model holds, never from the text last drawn', () => {
    expect(body).toContain("typing.current = typingStep(typing.current, { kind: 'shown', text: value })")
    expect(body).toContain('const after = typingStep(before, event)')
    expect(body).toContain('if (after.text !== before.text) onChange(after.text)')
    expect(body).toContain("onPress={() => act({ kind: 'tile', letter: tile, tiles: letters.kind })}")
    expect(body).toContain("onPress={() => act({ kind: 'erase' })}")
    expect(body).toContain("onChangeText={(text) => act({ kind: 'typed', text })}")
  })
  it('follow the cursor of the field, and drive it, only under a sentence', () => {
    expect(body).toMatch(/\{\.\.\.\(special \? \{ onSelectionChange: /)
    expect(body).toContain('const driven = special ? selectionOf(typing.current) : null')
    expect(body).toContain('{...(driven === null ? {} : { selection: driven })}')
  })
  it('are mixed again when the review asks the exercise again', () => {
    for (const file of ['../today/ReviewSession.tsx', '../review/FreeSession.tsx']) expect(source(file)).toContain('seed={`${day}:${head.id}:${head.again}`}')
  })
  it('are locked with the field after the check, and the delete button goes', () => {
    expect(body).toContain('editable={!locked}')
    expect(body).toContain('disabled={locked}')
    expect(body).toContain("exact && !locked && value !== ''")
  })
  it('keep the Check button above the keyboard in the review too', () => {
    expect(source('../today/ExerciseStep.tsx')).toMatch(/<KeyboardAvoidingView[^>]*>\s+<ExerciseStage/)
  })
})
