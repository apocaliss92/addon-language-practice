import type { Language, LessonItem, LevelContent } from '../../../shared/content-schema.js'
import { recogniseCard } from '../../../shared/id-maps.js'
import { profileOf, stripAccents } from '../../../shared/languages/index.js'
import type { Progress } from '../../../shared/progress.js'
import { labelTerm } from '../level-flow.js'
import { strengthOf, type Strength } from './strength.js'

/** A word of the downloaded content, with the unit it is taught in. */
export interface CatalogWord {
  readonly id: string
  readonly cardId: string
  readonly item: LessonItem
  readonly language: Language
  readonly unit: string
}

/** Every word and phrase of the levels, once, in the order of the content. */
export function wordCatalog(modules: readonly LevelContent[]): readonly CatalogWord[] {
  const seen = new Set<string>()
  const words: CatalogWord[] = []
  for (const level of modules) {
    for (const unit of level.units) {
      for (const lesson of unit.lessons) {
        for (const item of lesson.items) {
          if (seen.has(item.id)) continue
          seen.add(item.id)
          words.push({ id: item.id, cardId: recogniseCard(item.id), item, language: level.to, unit: unit.title })
        }
      }
    }
  }
  return words
}

/** A word the learner has a card for, with how well it is known. */
export interface WordRow extends CatalogWord {
  readonly strength: Strength
}

/** The words the learner has met: the progress says which, the content says what they are. */
export function wordRows(catalog: readonly CatalogWord[], progress: Progress): readonly WordRow[] {
  return catalog.flatMap((word) => {
    const card = progress.cards[word.cardId]
    return card === undefined ? [] : [{ ...word, strength: strengthOf(card) }]
  })
}

export type WordFilter = 'all' | 'unsure' | 'new'

export interface WordCounts {
  readonly all: number
  readonly unsure: number
  readonly new: number
}

export function wordCounts(rows: readonly WordRow[]): WordCounts {
  return { all: rows.length, unsure: rows.filter((r) => r.strength === 'unsure').length, new: rows.filter((r) => r.strength === 'new').length }
}

/** The plural of a noun with its article (`die Anschlüsse`), or null: no plural, or a plural-only noun, whose term already is one. */
export function pluralShown(item: LessonItem, language: Language): string | null {
  if (item.kind !== 'word' || item.pos !== 'noun' || typeof item.plural !== 'string') return null
  const article = profileOf(language).pluralArticle
  return article === null ? item.plural : `${article} ${item.plural}`
}

/** The forms a verb is learned with: its participle and the auxiliary it takes. */
export function verbForms(item: LessonItem): string | null {
  if (item.kind !== 'word' || item.pos !== 'verb' || item.participle === undefined) return null
  return item.auxiliary === undefined ? item.participle : `${item.participle} (${item.auxiliary})`
}

const searchable = (row: WordRow): string => stripAccents([row.item.term, labelTerm(row.item, row.language), pluralShown(row.item, row.language) ?? '', row.item.meaning].join(' '))

/** The rows of a filter whose word, plural or meaning holds every word typed (case and accents ignored). */
export function filterWords(rows: readonly WordRow[], filter: WordFilter, query: string): readonly WordRow[] {
  const needles = stripAccents(query).split(' ').filter((n) => n !== '')
  return rows.filter((row) => (filter === 'all' || row.strength === filter) && needles.every((n) => searchable(row).includes(n)))
}
