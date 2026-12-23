import type { Lesson } from '../../shared/content-schema.js'

/** The heading of a lesson's rule: the short label of its grammar point when the spine has one, else the lesson's own written point. */
export function lessonHeading(lesson: Pick<Lesson, 'grammar' | 'grammarTag'>, spine: ReadonlyMap<string, string>): string {
  const label = lesson.grammarTag === undefined ? undefined : spine.get(lesson.grammarTag)
  return label !== undefined && label !== '' ? label : lesson.grammar
}
