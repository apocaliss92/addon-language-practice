/** Every check of the content validator, for one pair. Errors stop the build; near-duplicates warn. */
import { error, type Finding } from './findings.js'
import { checkAuthoring } from './checks/authoring.js'
import { checkExercises } from './checks/exercises.js'
import { checkIdFormats, checkIdMap, checkIds, checkLock } from './checks/ids.js'
import { checkGrammar } from './checks/grammar.js'
import { checkItems } from './checks/items.js'
import { checkLevelRead } from './checks/level-read.js'
import { checkTextRules } from './checks/text-rules.js'
import { checkStories } from './checks/stories.js'
import type { PairModel } from './model.js'
import type { PairTree, SourceFile } from './tree.js'

/** Pairs whose units are not shipped until a second, independent check is recorded on them. */
export const REVIEW_REQUIRED: ReadonlySet<string> = new Set(['it-de'])

function checkReview(model: PairModel): Finding[] {
  if (!REVIEW_REQUIRED.has(model.pair)) return []
  const stories = model.stories.filter(({ story }) => story.review === undefined).map(({ file, story }) => error('review-missing', file, `story ${story.id} has no review record; ${model.pair} does not ship without one`, [story.id]))
  const units = model.levels.flatMap((l) =>
    l.units.filter(({ unit }) => unit.review === undefined).map(({ file, unit }) => error('review-missing', file, `unit ${unit.id} has no review record; ${model.pair} does not ship without one`, [unit.id])),
  )
  return [...units, ...stories]
}

const filesOf = (tree: PairTree): readonly SourceFile[] => [
  ...tree.levels.flatMap((l) => [l.index, ...l.units, ...(l.idioms === null ? [] : [l.idioms])]),
  ...(tree.placement === null ? [] : [tree.placement]),
  ...(tree.grammar === undefined || tree.grammar === null ? [] : [tree.grammar]),
  ...(tree.stories ?? []),
]

export function validatePair(model: PairModel, tree: PairTree): Finding[] {
  return [
    ...checkIds(model),
    ...checkIdFormats(model),
    ...checkLock(model),
    ...checkIdMap(model),
    ...checkGrammar(model),
    ...checkItems(model),
    ...checkExercises(model),
    ...checkAuthoring(model),
    ...checkLevelRead(model),
    ...checkStories(model),
    ...checkReview(model),
    ...filesOf(tree).flatMap((f) => checkTextRules(f.file, f.json)),
  ]
}
