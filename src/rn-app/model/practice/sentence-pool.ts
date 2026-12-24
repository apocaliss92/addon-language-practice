import type { Exercise, LevelContent } from '../../../shared/content-schema.js'
import { recogniseCard } from '../../../shared/id-maps.js'
import { isCardShown, type Progress } from '../../../shared/progress.js'
import { sentenceCards, type SentenceCard } from '../../../shared/sentences/sentence-cards.js'
import type { PoolExercise } from '../today/pool.js'

/** A sentence card as the exercise the player already knows: choose the word for the gap, then hear the whole sentence. */
export function sentenceExercise(card: SentenceCard): Exercise {
  return {
    id: card.id,
    type: 'choice',
    items: [card.itemId],
    skill: 'reading',
    activity: 'sentences',
    prompt: card.sentence,
    gloss: card.translation,
    speech: card.full,
    optionsIn: 'learned',
    options: [...card.options],
    answer: card.options.indexOf(card.answer),
    explanation: card.explanation,
  }
}

/** Every sentence card of the levels on the phone, as exercises the review can ask. */
export function sentencePool(modules: readonly LevelContent[]): readonly PoolExercise[] {
  return sentenceCards({ modules }).map((card): PoolExercise => ({ exercise: sentenceExercise(card), lessonId: card.lessonId, level: card.level, made: 'sentence' }))
}

/** The words the learner has met: they have a card in the review. */
export const isMet = (progress: Progress, itemId: string): boolean => {
  const card = recogniseCard(itemId)
  return progress.cards[card] !== undefined && isCardShown(progress, card)
}

/** Only what is about words already met: the rest waits for its lesson. */
export function metOnly(pool: readonly PoolExercise[], progress: Progress): readonly PoolExercise[] {
  return pool.filter((entry) => entry.exercise.items.every((id) => isMet(progress, id)))
}
