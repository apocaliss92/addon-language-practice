/**
 * The ids lock. The build only READS it; this is the one place that writes it, run by `npm run content:lock`.
 * An id that vanished is refused unless the command names it in `removals` with a reason; an id whose lemma
 * changed is always refused (the new word gets a new id).
 */
import { CONTENT_SCHEMA_VERSION } from '../shared/content/common.js'
import type { IdsLock } from '../shared/content/catalog.js'
import { exercisesOf, itemsOf, lessonsOf, type PairModel } from './model.js'

export interface LockResult {
  readonly lock: IdsLock
  readonly problems: readonly string[]
}

const sorted = (ids: Iterable<string>): string[] => [...new Set(ids)].toSorted()

export function updateLock(model: PairModel, previous: IdsLock | null, removals: Readonly<Record<string, string>>): LockResult {
  const problems: string[] = []
  const items = new Map(itemsOf(model).map((r) => [r.item.id, r.item.term]))
  const lessons = new Set(lessonsOf(model).map((r) => r.lesson.id))
  const exercises = new Set(exercisesOf(model).filter((r) => r.order !== null).map((r) => r.exercise.id))
  const removed = new Map((previous?.removed ?? []).map((r) => [r.id, r.reason]))

  const itemLock: Record<string, { term: string }> = { ...(previous?.items ?? {}) }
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
  for (const [id, reason] of Object.entries(removals)) {
    const live = items.has(id) || lessons.has(id) || exercises.has(id)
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
    removed: [...removed].map(([id, reason]) => ({ id, reason })).toSorted((a, b) => a.id.localeCompare(b.id)),
  }
  return { lock, problems }
}
