/**
 * The mistakes list: per exercise id, the last wrong answer and how many right answers followed it. It is
 * its own stored value, not a marker in a day: the daily markers are cut at a cap by their text, which loses
 * and reorders answers, and an older app ranks an unknown marker like any other and may cut real ones.
 *
 * Rules: a wrong answer (re)starts the mistake and the count; a right answer counts one for an open mistake
 * and does nothing for an exercise that is not one; two right answers in a row close it. Ungraded and
 * skipped answers never reach it. Two copies merge by the later wrong answer (it wins as a whole); two
 * copies of the same wrong answer keep the larger count, so a right answer one phone saw is not lost.
 * A right answer one phone gave about a wrong answer another phone replaced is lost: that is the limit.
 *
 * What an older app left behind is read as it was before this list existed (`legacyMistakes`: the lesson
 * records and the `r`/`w` day markers), for every exercise this list has no entry for. Nothing is migrated:
 * the first answer to such an exercise writes its entry from that reading.
 */
import { z } from 'zod'
import type { Progress } from './progress.js'

/** Entries kept at most; resolved ones go first, then the oldest wrong answer. About 50 KB at the largest ids and texts. */
export const MAX_MISTAKES = 200
/** The wrong answer is kept to this many characters. */
export const MISTAKE_TEXT_LENGTH = 80
/** Right answers in a row that close a mistake. */
export const RIGHTS_TO_LEAVE = 2

const DAY = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)

export const MistakeSchema = z.object({
  /** The wrong answer as shown, '' when there is nothing worth showing (pairs, order) or the mistake is closed. */
  wrong: z.string().max(MISTAKE_TEXT_LENGTH),
  /** When the last wrong answer was given; the later one wins a merge. */
  at: z.string().min(1),
  /** The local day of that wrong answer. */
  day: DAY,
  /** The local day of the last graded answer, right or wrong. */
  last: DAY,
  /** Right answers since the wrong one, 0 to `RIGHTS_TO_LEAVE`. */
  rights: z.number().int().min(0).max(RIGHTS_TO_LEAVE),
  /** Whether the exercise was a mistake before the first answer of `last`: the day's plan reads it, so answering never reshuffles it. */
  wasOpen: z.boolean(),
})
export type Mistake = z.infer<typeof MistakeSchema>
export type Mistakes = Readonly<Record<string, Mistake>>

export const MistakesSchema = z
  .record(z.string().min(1).max(100), MistakeSchema)
  .refine((m) => Object.keys(m).length <= MAX_MISTAKES, 'too many mistakes')

export const isOpen = (m: Mistake): boolean => m.rights < RIGHTS_TO_LEAVE

function tidy(m: Mistake): Mistake {
  return isOpen(m) ? m : { ...m, wrong: '' }
}

/** The entry after one graded answer, given the entry before it (null when none). Null result: nothing changes. */
export function answerEntry(prev: Mistake | null, outcome: 'right' | 'wrong', shown: string | null, now: Date, day: string): Mistake | null {
  const wasOpen = prev === null ? false : prev.last === day ? prev.wasOpen : isOpen(prev)
  if (outcome === 'wrong') {
    const earliest = prev === null ? 0 : Date.parse(prev.at) + 1
    const when = new Date(Math.max(now.getTime(), earliest)).toISOString()
    return { wrong: (shown ?? '').slice(0, MISTAKE_TEXT_LENGTH), at: when, day, last: day, rights: 0, wasOpen }
  }
  if (prev === null || !isOpen(prev)) return null
  return tidy({ ...prev, rights: prev.rights + 1, last: day, wasOpen })
}

/** One entry out of two copies of it: the later wrong answer wins; the same one keeps the larger of each count. */
export function mergeMistake(a: Mistake, b: Mistake): Mistake {
  if (a.at !== b.at) return a.at > b.at ? a : b
  const lead = a.last === b.last ? null : a.last > b.last ? a : b
  return tidy({
    wrong: a.wrong >= b.wrong ? a.wrong : b.wrong,
    at: a.at,
    day: a.day >= b.day ? a.day : b.day,
    last: a.last >= b.last ? a.last : b.last,
    rights: Math.max(a.rights, b.rights),
    wasOpen: lead === null ? a.wasOpen || b.wasOpen : lead.wasOpen,
  })
}

/** At most `MAX_MISTAKES`: closed ones go first, then the oldest wrong answer, then the id, a total order every copy cuts the same way. */
export function capMistakes(entries: Mistakes): Mistakes {
  const ids = Object.keys(entries)
  if (ids.length <= MAX_MISTAKES) return entries
  const rank = (id: string): [number, string] => [isOpen(entries[id] as Mistake) ? 1 : 0, (entries[id] as Mistake).at]
  const ordered = ids.toSorted((x, y) => {
    const [ax, tx] = rank(x)
    const [ay, ty] = rank(y)
    return ax - ay || (tx < ty ? -1 : tx > ty ? 1 : 0) || (x < y ? -1 : x > y ? 1 : 0)
  })
  const out: Record<string, Mistake> = {}
  for (const id of ordered.slice(ids.length - MAX_MISTAKES).toSorted()) out[id] = entries[id] as Mistake
  return out
}

export function mergeMistakes(a: Mistakes, b: Mistakes): Mistakes {
  const out: Record<string, Mistake> = { ...a }
  for (const [id, entry] of Object.entries(b)) {
    const have = out[id]
    out[id] = have === undefined ? entry : mergeMistake(have, entry)
  }
  return capMistakes(out)
}

const REVIEW_MARKER = /^([rwRW])(\d+)\/(.+)$/

/**
 * The mistakes as they stood before this list existed: an exercise whose newest answer is wrong, read from
 * the lesson records (this run, else the newest earlier run) and the review markers of the days before
 * `before` (all days when null). The review wins when it was done at the lesson's run or later.
 */
export function legacyMistakes(progress: Progress, before: string | null): ReadonlyMap<string, Mistake> {
  const lessons = new Map<string, { readonly wrong: boolean; readonly run: number; readonly day: string }>()
  for (const record of Object.values(progress.completed)) {
    const runs = [{ run: record.run, outcomes: record.outcomes }, ...(record.earlier ?? [])]
    for (const { run, outcomes } of runs) {
      for (const [id, outcome] of Object.entries(outcomes)) {
        const known = lessons.get(id)
        if (known === undefined || run > known.run) lessons.set(id, { wrong: outcome === 'wrong', run, day: record.at.slice(0, 10) })
      }
    }
  }
  const reviews = new Map<string, { readonly wrong: boolean; readonly run: number; readonly day: string }>()
  for (const day of Object.keys(progress.daily).toSorted()) {
    if (before !== null && day >= before) continue
    for (const text of progress.daily[day] ?? []) {
      const match = REVIEW_MARKER.exec(text)
      if (match !== null) reviews.set(match[3] as string, { wrong: (match[1] as string).toLowerCase() === 'w', run: Number(match[2]), day })
    }
  }
  const out = new Map<string, Mistake>()
  for (const id of new Set([...lessons.keys(), ...reviews.keys()])) {
    const lesson = lessons.get(id)
    const review = reviews.get(id)
    const source = review !== undefined && (lesson === undefined || review.run >= lesson.run) ? review : lesson
    if (source === undefined || !source.wrong) continue
    out.set(id, { wrong: '', at: `${source.day}T00:00:00.000Z`, day: source.day, last: source.day, rights: 0, wasOpen: true })
  }
  return out
}

/**
 * Whether an entry is a mistake in the plan of `today`: as it stood when the day began, so answering during
 * the day neither moves an exercise between groups nor shrinks the plan.
 */
export function effectiveStanding(entry: Mistake, today: string): boolean {
  return entry.last === today ? entry.wasOpen : isOpen(entry)
}

/** The entry that counts for one exercise: the stored one, else what an older app left. */
export function effectiveMistake(progress: Progress, id: string, before: string | null): Mistake | null {
  return progress.mistakes[id] ?? legacyMistakes(progress, before).get(id) ?? null
}

/** Whether one exercise is a mistake in the plan of `today` (see `effectiveStanding`). */
export function standingMistake(progress: Progress, id: string, today: string): boolean {
  const entry = effectiveMistake(progress, id, today)
  return entry !== null && effectiveStanding(entry, today)
}
