import type { Translate } from '../i18n/translate.js'
import { plural } from '../plural.js'
import { percent } from '../model/format.js'
import type { LessonRow, ReadyUnitRow } from '../model/path.js'
import { minutesFor } from '../model/lesson-minutes.js'

/** The line under a unit in the list: how many lessons, and how far. */
export function unitSubtitle(t: Translate, row: ReadyUnitRow): string {
  const lessons = plural(t, 'path.lessonCount', row.lessons.length)
  if (row.state === 'done') return `${lessons}, ${t('path.allDone')}`
  if (row.state === 'not-started') return lessons
  const parts = [row.lessonsDone > 0 ? plural(t, 'path.doneCount', row.lessonsDone) : null, row.resume === null ? null : t('path.halfway')].filter((p): p is string => p !== null)
  return `${lessons} · ${parts.join(', ')}`
}

/** The line under a lesson: done (with its score when it has one), how far it got, or how many exercises it holds. */
export function lessonSubtitle(t: Translate, row: LessonRow): string {
  if (row.state === 'done') return row.score === null ? t('path.lessonDone') : t('path.lessonScore', { score: percent(row.score) })
  if (row.state === 'in-progress') return `${t('path.lessonOf', { done: row.done, total: row.total })} · ${t('path.minutesLeft', { n: minutesFor(row.total - row.done) })}`
  return `${plural(t, 'path.exerciseCount', row.total)} · ${t('path.minutesAbout', { n: minutesFor(row.total) })}`
}
