import { LEVELS, type Language, type LessonItem, type LevelContent, type Level } from '../../shared/content-schema.js'
import { recogniseCard } from '../../shared/id-maps.js'
import { genderBadge, profileOf } from '../../shared/languages/index.js'
import { unitDone, type Progress } from '../../shared/progress.js'

/**
 * The level after the latest progress: the learner moves up to the next downloaded level once every unit
 * of the current level is done (each lesson at the pass score). Never a level whose module is not on the
 * device, and never down.
 */
export function levelAfterProgress(progress: Progress, modules: readonly LevelContent[], current: Level): Level {
  const here = modules.filter((m) => m.level === current)
  if (here.length === 0) return current
  if (!here.every((m) => m.units.every((unit) => unitDone(unit, progress)))) return current
  const next = LEVELS.slice(LEVELS.indexOf(current) + 1).find((level) => modules.some((m) => m.level === level))
  return next ?? current
}

/** What a review card shows: the item and the language it is in. */
export interface CardView {
  readonly item: LessonItem
  readonly language: Language
}

/** Every review card of the downloaded levels by card id (`<item>:recognise`). */
export function cardIndex(levels: readonly LevelContent[]): ReadonlyMap<string, CardView> {
  const cards = new Map<string, CardView>()
  for (const level of levels) {
    for (const unit of level.units) {
      for (const lesson of unit.lessons) {
        for (const item of lesson.items) cards.set(recogniseCard(item.id), { item, language: level.to })
      }
    }
  }
  return cards
}

/** The word as it is written on a card: a noun with its article, the gender being part of the word. */
export function termShown(item: LessonItem, language: Language): string {
  const badge = item.kind === 'word' && item.pos === 'noun' ? genderBadge(profileOf(language), item.gender) : null
  return badge === null || badge.article === null ? item.term : `${badge.article} ${item.term}`
}
