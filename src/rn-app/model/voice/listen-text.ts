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

/** The item of the course with this id, or undefined when the content on this phone does not hold it. */
export type ItemLookup = (id: string) => Item | undefined

/** The forms of an item the course writes in the learned language: the term, the term with its article, the plural, the plural with its article. */
function learnedForms(item: Item, language: Language): readonly string[] {
  const profile = profileOf(language)
  const plural = item.kind === 'word' && item.pos === 'noun' && typeof item.plural === 'string' ? item.plural : null
  const plurals = plural === null ? [] : [plural, ...(profile.pluralArticle === null ? [] : [`${profile.pluralArticle} ${plural}`])]
  return [item.term, shownTerm(profile, item), ...plurals]
}

/**
 * What a choice reads after the answer: the text the exercise names (`speech`, the whole sentence of a gap), else the right
 * option, when the DATA says it is a text of the learned language. The exercise says which
 * language its options are in: learned, and the option is read exactly as written, also when it names no item; known
 * or neither, and there is nothing to read. An exercise written before that field (a unit kept on the phone) is read
 * only when its right option is a form of an item it tests. Its prompt is never read, blank or not: a prompt may carry
 * a question in the learner's language. The language of an option is never guessed from its letters.
 */
export function choiceSpeechOf(exercise: Extract<Exercise, { readonly type: 'choice' }>, language: Language, itemOf: ItemLookup): string | null {
  if (exercise.speech !== undefined) return exercise.speech
  const option = exercise.options[exercise.answer] ?? ''
  if (option === '') return null
  if (exercise.optionsIn !== undefined) return exercise.optionsIn === 'learned' ? option : null
  const tested = exercise.items.flatMap((id) => itemOf(id) ?? [])
  return tested.some((item) => learnedForms(item, language).includes(option)) ? option : null
}

/**
 * The learned-language text an exercise lets the learner hear AFTER answering, or null: the right sentence, the noun with
 * the article that was asked, or the right option of a choice when the data says it is in the learned language. Pairs have
 * one button per word.
 */
export function answerSpeechOf(exercise: Exercise, language: Language, itemOf: ItemLookup): string | null {
  switch (exercise.type) {
    case 'choice':
      return choiceSpeechOf(exercise, language, itemOf)
    case 'fill':
      return exercise.speech ?? exercise.full
    case 'translate':
    case 'idiom-complete':
      return exercise.full
    case 'reorder':
      return exercise.answer.join(' ')
    case 'gender':
      return genderSpeechOf(exercise, language)
    default:
      return null
  }
}

/** The noun of a gender exercise with the article that was asked, as the phone reads it; the noun alone in a language without articles. */
export function genderSpeechOf(exercise: Extract<Exercise, { readonly type: 'gender' }>, language: Language): string {
  const article = profileOf(language).articleFor(exercise.noun, exercise.answer)
  return article === null ? exercise.noun : withArticle(article, exercise.noun)
}

/** What the phone reads for a word, a phrase or an idiom: the text written for the phone, else the word as a card writes it (a noun with its article). */
export function itemSpeechOf(item: Item, language: Language): string {
  return item.speech ?? shownTerm(profileOf(language), item)
}
