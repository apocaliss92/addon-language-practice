import type { Exercise, Item, Language } from '../../../shared/content-schema.js'
import { profileOf, shownTerm, withArticle } from '../../../shared/languages/index.js'

/**
 * The learned-language text an exercise lets the learner hear BEFORE answering, or null. Only a text that is already on
 * screen and whose sound gives nothing away: the bare noun of a gender question (no article), an idiom whose meaning is
 * asked, the passage of a reading. A listening, a dictation and a pronunciation have their own player.
 */
export function promptSpeechOf(exercise: Exercise): string | null {
  switch (exercise.type) {
    case 'gender':
      return exercise.noun
    case 'idiom-meaning':
      return exercise.idiom
    case 'reading':
      return exercise.passage
    default:
      return null
  }
}

/**
 * The learned-language text an exercise lets the learner hear AFTER answering, or null: the right sentence, or the noun with
 * the article that was asked. A choice has none (its prompt and options mix both languages), pairs have one button per word.
 */
export function answerSpeechOf(exercise: Exercise, language: Language): string | null {
  switch (exercise.type) {
    case 'fill':
    case 'translate':
    case 'idiom-complete':
      return exercise.full
    case 'reorder':
      return exercise.answer.join(' ')
    case 'gender': {
      const article = profileOf(language).articleFor(exercise.noun, exercise.answer)
      return article === null ? exercise.noun : withArticle(article, exercise.noun)
    }
    default:
      return null
  }
}

/** What the phone reads for a word, a phrase or an idiom: the text written for the phone, else the word as a card writes it (a noun with its article). */
export function itemSpeechOf(item: Item, language: Language): string {
  return item.speech ?? shownTerm(profileOf(language), item)
}
