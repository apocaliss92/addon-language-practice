import type { LessonItem } from '../content/item.js'

/**
 * The meaning alone. Some words of the course also write their use there (`sich beschäftigen (mit + dat.): occuparsi (di)`,
 * `geloso (eifersüchtig auf + acc.: di)`, `sich etwas merken: tenere a mente`), which the lemma beside it already says.
 */
export function meaningOf(item: LessonItem, lemma: string): string {
  const own = item.meaning.startsWith(lemma) || item.meaning.startsWith('sich ') ? item.meaning.replace(/^[^:]*: /, '') : item.meaning
  return own.replace(/ ?\([^)]*\+[^)]*\)/g, '').trim() || item.meaning
}
