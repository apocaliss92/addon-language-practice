import { normalizeAnswer } from '../../shared/answer-check.js'
import type { Exercise, Word } from '../../shared/content-schema.js'

function textsOf(exercise: Exercise): readonly string[] {
  switch (exercise.type) {
    case 'choice':
      return [exercise.prompt, ...exercise.options]
    case 'fill':
    case 'translate':
      return [exercise.prompt, ...exercise.answers]
    case 'reorder':
      return [exercise.prompt, exercise.answer.join(' ')]
    case 'listening':
      return [exercise.spoken, ...exercise.answers]
    case 'pronunciation':
      return [exercise.phrase, exercise.meaning]
  }
}

/**
 * The words of a lesson that one exercise actually practised: the word (or its meaning) appears in
 * what the learner saw or wrote. A word no finished exercise met does not enter the review.
 */
export function wordsMetIn(exercise: Exercise, words: readonly Word[]): readonly Word[] {
  const haystack = ` ${textsOf(exercise).map(normalizeAnswer).join(' ')} `
  return words.filter((word) => [word.term, word.meaning].some((form) => {
    const needle = normalizeAnswer(form)
    return needle !== '' && haystack.includes(` ${needle} `)
  }))
}
