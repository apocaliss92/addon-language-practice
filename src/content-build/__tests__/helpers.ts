import { buildContent } from '../build.js'
import type { Finding } from '../findings.js'
import type { PairTree } from '../tree.js'
import { sampleDeck, sampleLevel, sampleLock, samplePlacement, sampleTree, sampleUnit } from '../../shared/content/__tests__/sample.js'
import type { Exercise } from '../../shared/content/exercise.js'
import type { LessonItem } from '../../shared/content/item.js'
import type { UnitFile } from '../../shared/content/lesson.js'

export const NOW = new Date('2026-12-22T00:00:00.000Z')
export const codes = (findings: readonly Finding[]): string[] => findings.map((f) => f.code)
export const severityOf = (findings: readonly Finding[], code: string): string | undefined => findings.find((f) => f.code === code)?.severity

export interface Over {
  unit?: unknown
  lock?: unknown
  noLock?: boolean
  placement?: unknown
  deck?: unknown
  idMap?: unknown
  pair?: string
}

/** The sample tree with one unit (and optionally the lock, placement, idioms or id map) replaced. */
export function build(over: Over = {}) {
  const base = sampleTree().pairs[0] as PairTree
  const level = base.levels[0]
  if (level === undefined) throw new Error('sample has a level')
  const pair: PairTree = {
    ...base,
    lock: over.noLock === true ? null : { file: 'it-de/ids.lock.json', json: over.lock ?? sampleLock() },
    placement: { file: 'it-de/placement.json', json: over.placement ?? samplePlacement() },
    idMap: over.idMap === undefined ? null : { file: 'it-de/id-map.json', json: over.idMap },
    levels: [
      {
        ...level,
        index: { file: 'it-de/a1/index.json', json: sampleLevel() },
        units: [{ file: 'it-de/a1/tiere.json', json: over.unit ?? sampleUnit() }],
        idioms: { file: 'it-de/a1/idioms.json', json: over.deck ?? sampleDeck() },
      },
    ],
  }
  return buildContent({ pairs: [pair] }, NOW)
}

export function withExercise(index: number, patch: (e: Exercise) => Exercise): UnitFile {
  const unit = sampleUnit()
  const lesson = unit.lessons[0]
  if (lesson === undefined) throw new Error('sample has a lesson')
  return { ...unit, lessons: [{ ...lesson, exercises: lesson.exercises.map((e, i) => (i === index ? patch(e) : e)) }] }
}

/** The sample unit with its items replaced by `patch(items)`. */
export function withItems(patch: (items: readonly LessonItem[]) => readonly LessonItem[]): UnitFile {
  const unit = sampleUnit()
  const lesson = unit.lessons[0]
  if (lesson === undefined) throw new Error('sample has a lesson')
  return { ...unit, lessons: [{ ...lesson, items: [...patch(lesson.items)] }] }
}

/** The sample moved to a pair whose learned language is Italian (en-it), with one exercise replaced. */
export function italian(index: number, patch: (e: Exercise) => Exercise) {
  const base = sampleTree().pairs[0] as PairTree
  const unit = withExercise(index, patch)
  const retarget = (json: unknown): unknown => (typeof json === 'object' && json !== null ? { ...json, pair: 'en-it' } : json)
  const pair: PairTree = {
    ...base,
    pair: 'en-it',
    lock: { file: 'en-it/ids.lock.json', json: retarget(sampleLock()) },
    idMap: null,
    placement: { file: 'en-it/placement.json', json: retarget(samplePlacement()) },
    levels: [{ level: 'a1', index: { file: 'en-it/a1/index.json', json: retarget(sampleLevel()) }, units: [{ file: 'en-it/a1/tiere.json', json: retarget(unit) }], idioms: { file: 'en-it/a1/idioms.json', json: retarget(sampleDeck()) } }],
  }
  return buildContent({ pairs: [pair] }, NOW)
}
