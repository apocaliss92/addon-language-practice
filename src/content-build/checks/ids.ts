/**
 * Ids: unique in the whole pair, consistent with the files that hold them, and never lost against the
 * lock. The lock is written only by `npm run content:lock`; the build only reads it.
 */
import { error, type Finding } from '../findings.js'
import { exercisesOf, itemsOf, lessonsOf, type PairModel } from '../model.js'

function duplicates(kind: string, entries: readonly { readonly id: string; readonly file: string }[]): Finding[] {
  const seen = new Map<string, string>()
  const out: Finding[] = []
  for (const { id, file } of entries) {
    const first = seen.get(id)
    if (first === undefined) seen.set(id, file)
    else out.push(error('duplicate-id', file, `${kind} id ${id} is already used in ${first}`, [id]))
  }
  return out
}

export function checkIds(model: PairModel): Finding[] {
  const findings: Finding[] = []
  const units = model.levels.flatMap((l) => l.units.map(({ file, unit }) => ({ id: unit.id, file })))
  findings.push(...duplicates('unit', units))
  findings.push(...duplicates('lesson', lessonsOf(model).map((r) => ({ id: r.lesson.id, file: r.file }))))
  findings.push(...duplicates('item', itemsOf(model).map((r) => ({ id: r.item.id, file: r.file }))))
  findings.push(...duplicates('exercise', exercisesOf(model).map((r) => ({ id: r.exercise.id, file: r.file }))))

  for (const l of model.levels) {
    const listed = new Set(l.index.units.map((u) => u.id))
    const present = new Set(l.units.map((u) => u.unit.id))
    for (const { file, unit } of l.units) {
      if (!listed.has(unit.id)) findings.push(error('unit-unlisted', file, `unit ${unit.id} is not in ${l.indexFile}`, [unit.id]))
      if (unit.pair !== model.pair || unit.level !== l.level) findings.push(error('unit-place', file, `the file says ${unit.pair} ${unit.level} but sits in ${model.pair}/${l.level}`, [unit.id]))
      if (!file.endsWith(`/${unit.id}.json`)) findings.push(error('unit-file-name', file, `the file name is not the unit id ${unit.id}`, [unit.id]))
    }
    for (const id of listed) if (!present.has(id)) findings.push(error('unit-missing', l.indexFile, `unit ${id} is listed but has no valid file`, [id]))
    if (l.index.pair !== model.pair || l.index.level !== l.level) findings.push(error('index-place', l.indexFile, `the index says ${l.index.pair} ${l.index.level}`))
    if (l.deck !== null && (l.deck.deck.pair !== model.pair || l.deck.deck.level !== l.level)) findings.push(error('index-place', l.deck.file, 'the idiom deck sits in the wrong level'))
  }
  return findings
}

/** The lock: an id once published is never lost, never changes its lemma, and a removed id is never reused. */
export function checkLock(model: PairModel): Finding[] {
  if (model.lock === null) return []
  const { file, lock } = model.lock
  const findings: Finding[] = []
  if (lock.pair !== model.pair) findings.push(error('lock-pair', file, `the lock is for ${lock.pair}`))
  const removed = new Set(lock.removed.map((r) => r.id))
  const items = new Map(itemsOf(model).map((r) => [r.item.id, r.item]))
  const lessons = new Set(lessonsOf(model).map((r) => r.lesson.id))
  const exercises = new Set(exercisesOf(model).map((r) => r.exercise.id))

  for (const [id, entry] of Object.entries(lock.items)) {
    const item = items.get(id)
    if (item === undefined) {
      if (!removed.has(id)) findings.push(error('lock-lost', file, `item ${id} was published and is gone; run content:lock with --remove ${id}=<reason> if that is on purpose`, [id]))
    } else if (item.term !== entry.term) {
      findings.push(error('lock-lemma', file, `item ${id} was "${entry.term}" and is now "${item.term}"; an id keeps its lemma, give the new word a new id`, [id]))
    }
  }
  const lostOf = (kind: string, published: readonly string[], present: ReadonlySet<string>): void => {
    for (const id of published) {
      if (!present.has(id) && !removed.has(id)) findings.push(error('lock-lost', file, `${kind} ${id} was published and is gone; run content:lock with --remove ${id}=<reason> if that is on purpose`, [id]))
    }
  }
  lostOf('lesson', lock.lessons, lessons)
  lostOf('exercise', lock.exercises, exercises)

  for (const id of removed) {
    if (items.has(id) || lessons.has(id) || exercises.has(id)) findings.push(error('lock-reused', file, `${id} was removed and must not be used again`, [id]))
  }
  return findings
}

/** The id map moves progress from the previous content's ids: every target it names must exist, and no source may be a live id. */
export function checkIdMap(model: PairModel): Finding[] {
  if (model.idMap === null) return []
  const { file, map } = model.idMap
  const findings: Finding[] = []
  const items = new Set(itemsOf(model).map((r) => r.item.id))
  const lessons = new Set(lessonsOf(model).map((r) => r.lesson.id))
  const exercises = new Set(exercisesOf(model).map((r) => r.exercise.id))
  const sets: readonly [string, Readonly<Record<string, string | null>>, ReadonlySet<string>][] = [
    ['word', map.words, items],
    ['lesson', map.lessons, lessons],
    ['exercise', map.exercises, exercises],
  ]
  for (const [kind, entries, live] of sets) {
    for (const [from, to] of Object.entries(entries)) {
      if (to !== null && !live.has(to)) findings.push(error('idmap-target', file, `${kind} ${from} maps to ${to}, which does not exist`, [from, to]))
      if (live.has(from)) findings.push(error('idmap-source-live', file, `${kind} ${from} is mapped away but is also a live id`, [from]))
    }
  }
  return findings
}
