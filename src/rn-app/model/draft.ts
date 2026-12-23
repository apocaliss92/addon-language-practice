import type { Exercise, Gender } from '../../shared/content-schema.js'
import type { Answer } from './grade.js'
import { emptyMatch, isComplete, type MatchState } from './match.js'

/** What the learner has entered so far for ONE exercise. */
export interface Draft {
  readonly index: number | null
  readonly gender: Gender | null
  readonly text: string
  /** Indices into the exercise's `words`, in the order tapped. */
  readonly built: readonly number[]
  /** What the phone made of the pronunciation, once it has listened. */
  readonly spoken: { readonly complete: boolean } | null
  readonly match: MatchState
  /** The option picked for each question of a reading. */
  readonly picks: readonly (number | null)[]
}

export function emptyDraft(exercise: Exercise): Draft {
  return {
    index: null,
    gender: null,
    text: '',
    built: [],
    spoken: null,
    match: emptyMatch(exercise.type === 'match' ? exercise.pairs.length : 0),
    picks: exercise.type === 'reading' ? exercise.questions.map(() => null) : [],
  }
}

/** The answer a draft stands for, or null while it is not complete enough to be checked. */
export function answerOf(exercise: Exercise, draft: Draft): Answer | null {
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
      return draft.spoken === null ? null : { kind: 'spoken', complete: draft.spoken.complete }
    case 'match':
      return isComplete(draft.match) ? { kind: 'pairs', value: draft.match.pairs } : null
    case 'reading':
      return draft.picks.length > 0 && draft.picks.every((p) => p !== null) ? { kind: 'answers', value: draft.picks } : null
  }
}
