import type { Exercise } from '../../shared/content-schema.js'
import type { Translate } from '../i18n/index.js'

/** The text under the exercise's label: what the learner is asked. A listening one is not written out before the answer. */
export function promptOf(exercise: Exercise, t: Translate): string {
  switch (exercise.type) {
    case 'choice':
    case 'fill':
    case 'translate':
    case 'reorder':
    case 'idiom-complete':
      return exercise.prompt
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
      return ''
    case 'reading':
      return exercise.passage
  }
}
