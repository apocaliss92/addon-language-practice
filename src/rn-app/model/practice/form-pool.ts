import type { Exercise, Level, LevelContent } from '../../../shared/content-schema.js'
import { levelIndex } from '../../../shared/content/common.js'
import { FORM_KINDS, formCards, formKindOf, type FormCard, type FormKind } from '../../../shared/forms/form-cards.js'
import type { Progress } from '../../../shared/progress.js'
import type { PoolExercise } from '../today/pool.js'

/** A form card as the exercise the player already knows: write what goes in the gap, with the letters of the word under it. */
export function formExercise(card: FormCard): Exercise {
  return {
    id: card.id,
    type: 'fill',
    items: [card.itemId],
    skill: 'writing',
    activity: 'writing',
    prompt: card.prompt,
    gloss: card.hint,
    answers: [card.answer],
    full: card.full,
    ...(card.speech === undefined ? {} : { speech: card.speech }),
    ...(card.others.length === 0 ? {} : { others: [...card.others] }),
    explanation: card.explanation,
  }
}

/** Every form card of the levels on the phone, as exercises free training can ask. */
export function formPool(modules: readonly LevelContent[]): readonly PoolExercise[] {
  return formCards(modules).map((card): PoolExercise => ({ exercise: formExercise(card), lessonId: card.lessonId, level: card.level, made: 'form' }))
}

/** The point of the grammar spine that teaches a kind of form, and its level for a learner who started above it. */
const TAUGHT_BY: Readonly<Record<FormKind, { readonly tag: string; readonly level: Level }>> = {
  present: { tag: 'stem-change-e-i', level: 'A1' },
  perfect: { tag: 'perfect-sein', level: 'A1' },
  preterite: { tag: 'preterite-mixed', level: 'A2' },
  plural: { tag: 'noun-plurals', level: 'A1' },
  comparative: { tag: 'comparative-irregular', level: 'A2' },
}

/** The lessons that teach each point, by tag. */
export function grammarLessons(modules: readonly LevelContent[]): ReadonlyMap<string, readonly string[]> {
  const lessons = new Map<string, readonly string[]>()
  for (const lesson of modules.flatMap((m) => m.units.flatMap((u) => u.lessons))) {
    if (lesson.grammarTag !== undefined) lessons.set(lesson.grammarTag, [...(lessons.get(lesson.grammarTag) ?? []), lesson.id])
  }
  return lessons
}

/**
 * Only the kinds of form the learner was taught: a word of the first lessons has a preterite too, which comes a level later.
 * A kind is ready once a lesson on it was done, or when the learner's level is above the one that teaches it.
 */
export function formsReady(pool: readonly PoolExercise[], lessons: ReadonlyMap<string, readonly string[]>, progress: Progress): readonly PoolExercise[] {
  const { level } = progress
  const isReady = (kind: FormKind): boolean => {
    const taught = TAUGHT_BY[kind]
    return (level !== null && levelIndex(level) > levelIndex(taught.level)) || (lessons.get(taught.tag) ?? []).some((id) => progress.completed[id] !== undefined)
  }
  const ready = new Set(FORM_KINDS.filter(isReady))
  return pool.filter((entry) => {
    const kind = formKindOf(entry.exercise.id)
    return kind !== null && ready.has(kind)
  })
}
