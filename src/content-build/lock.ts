/**
 * The ids lock. The build only READS it; this is the one place that writes it, run by `npm run content:lock`.
 * An id that vanished is refused unless the command names it in `removals` with a reason; an id whose lemma
 * changed is always refused: a corrected spelling is a RENAME (`renames`, old id to new id), which keeps the
 * learner's progress, and any other change of meaning is a new word with a new id.
 */
import { CONTENT_SCHEMA_VERSION } from '../shared/content/common.js'
import type { IdMap, IdsLock } from '../shared/content/catalog.js'
import { exercisesOf, itemsOf, lessonsOf, type PairModel } from './model.js'

export interface LockResult {
  readonly lock: IdsLock
  readonly problems: readonly string[]
}

const sorted = (ids: Iterable<string>): string[] => [...new Set(ids)].toSorted()

export interface LockChanges {
  /** Published ids taken away on purpose, each with its reason. */
  readonly removals: Readonly<Record<string, string>>
  /** Item ids whose lemma was respelled: old id to the new id. */
  readonly renames: Readonly<Record<string, string>>
}

export const NO_CHANGES: LockChanges = { removals: {}, renames: {} }

export function updateLock(model: PairModel, previous: IdsLock | null, changes: LockChanges = NO_CHANGES): LockResult {
  const { removals, renames } = changes
  const problems: string[] = []
  const items = new Map(itemsOf(model).map((r) => [r.item.id, r.item.term]))
  const lessons = new Set(lessonsOf(model).map((r) => r.lesson.id))
  const exercises = new Set(exercisesOf(model).filter((r) => r.order !== null).map((r) => r.exercise.id))
  const stories = new Map(model.stories.map(({ story }) => [story.id, story.chapters.map((c) => c.id)]))
  const removed = new Map((previous?.removed ?? []).map((r) => [r.id, r.reason]))

  const itemLock: Record<string, { term: string }> = { ...(previous?.items ?? {}) }
  const renamed = new Map((previous?.renamed ?? []).map((r) => [r.from, r.to]))
  for (const [from, to] of Object.entries(renames)) {
    const term = items.get(to)
    if (itemLock[from] === undefined) problems.push(`${from} was never published, there is nothing to rename`)
    else if (items.has(from)) problems.push(`${from} is still in the content: a rename moves the id, it does not copy it`)
    else if (term === undefined) problems.push(`${to} is not in the content: write the respelled item first`)
    else if (itemLock[to] !== undefined || removed.has(to) || renamed.has(to)) problems.push(`${to} was already published and cannot be the target of a rename`)
    else {
      itemLock[to] = { term }
      delete itemLock[from]
      renamed.set(from, to)
    }
  }
  for (const [id, term] of items) {
    if (removed.has(id)) problems.push(`${id} was removed and cannot be published again`)
    else if (itemLock[id] !== undefined && itemLock[id].term !== term) problems.push(`item ${id} changed its lemma from "${itemLock[id].term}" to "${term}"`)
    else itemLock[id] = { term }
  }
  const keep = (published: readonly string[], now: ReadonlySet<string>, kind: string): string[] => {
    const out = new Set<string>(published.filter((id) => !removed.has(id)))
    for (const id of now) if (!removed.has(id)) out.add(id)
    for (const id of published) {
      if (!now.has(id) && removals[id] === undefined && !removed.has(id)) problems.push(`${kind} ${id} is gone; name it with --remove ${id}=<reason>`)
    }
    return sorted(out)
  }
  for (const id of Object.keys(itemLock)) {
    if (!items.has(id) && !removed.has(id) && removals[id] === undefined) {
      problems.push(`item ${id} is gone; name it with --remove ${id}=<reason>`)
    }
  }
  const lessonIds = keep(previous?.lessons ?? [], lessons, 'lesson')
  const exerciseIds = keep(previous?.exercises ?? [], exercises, 'exercise')
  const storyLock = new Map(Object.entries(previous?.stories ?? {}))
  for (const [id, chapters] of stories) {
    if (removed.has(id)) problems.push(`${id} was removed and cannot be published again`)
    else storyLock.set(id, keep(storyLock.get(id) ?? [], new Set(chapters), 'chapter'))
  }
  for (const id of [...storyLock.keys()]) {
    if (stories.has(id)) continue
    if (removals[id] === undefined && !removed.has(id)) problems.push(`story ${id} is gone; name it with --remove ${id}=<reason>`)
    else storyLock.delete(id)
  }
  const chapterIds = new Set([...stories.values()].flat())
  for (const [id, reason] of Object.entries(removals)) {
    const live = stories.has(id) || chapterIds.has(id) || items.has(id) || lessons.has(id) || exercises.has(id)
    if (live) problems.push(`${id} is still in the content, it cannot be removed`)
    else removed.set(id, reason)
  }
  const dropped = (list: readonly string[]): string[] => list.filter((id) => !removed.has(id))
  for (const id of removed.keys()) delete itemLock[id]
  const lock: IdsLock = {
    schemaVersion: CONTENT_SCHEMA_VERSION,
    pair: model.pair,
    items: Object.fromEntries(Object.entries(itemLock).toSorted(([a], [b]) => a.localeCompare(b))),
    lessons: dropped(lessonIds),
    exercises: dropped(exerciseIds),
    stories: Object.fromEntries([...storyLock].map(([id, chapters]): [string, string[]] => [id, dropped(chapters)]).toSorted(([a], [b]) => a.localeCompare(b))),
    removed: [...removed].map(([id, reason]) => ({ id, reason })).toSorted((a, b) => a.id.localeCompare(b.id)),
    renamed: [...renamed].map(([from, to]) => ({ from, to })).toSorted((a, b) => a.from.localeCompare(b.from)),
  }
  return { lock, problems }
}

/** The id map with the renames of the lock added, so a card `<old>:<facet>` follows its item. */
export function withRenames(map: IdMap | null, pair: string, renames: Readonly<Record<string, string>>): IdMap {
  const base: IdMap = map ?? { schemaVersion: CONTENT_SCHEMA_VERSION, pair, words: {}, lessons: {}, exercises: {} }
  return { ...base, renames: { ...(base.renames ?? {}), ...renames } }
}
