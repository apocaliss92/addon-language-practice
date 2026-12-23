import type { Lesson } from '../../shared/content-schema.js'

/** The most topics a unit shows as chips; the rest are in its lessons. */
export const MAX_TOPICS = 2

/** The short labels of the grammar points a unit's lessons teach, in lesson order, each once. A point the spine does not name is left out. */
export function unitTopics(lessons: readonly Pick<Lesson, 'grammarTag'>[], spine: ReadonlyMap<string, string>): readonly string[] {
  const labels = lessons.flatMap((lesson) => {
    const label = lesson.grammarTag === undefined ? undefined : spine.get(lesson.grammarTag)
    return label === undefined || label === '' ? [] : [label]
  })
  return [...new Set(labels)].slice(0, MAX_TOPICS)
}
