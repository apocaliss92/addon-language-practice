/** The published Italian to German course, read from the content folder, and a small level made by hand. */
import { readFileSync } from 'node:fs'
import { LevelSourceSchema, UnitFileSchema, type Example, type Lesson, type LessonItem, type LevelContent } from '../../content-schema.js'
import type { Exercise } from '../../content/exercise.js'

const read = (path: string): unknown => JSON.parse(readFileSync(new URL(`../../../../content/it-de/${path}`, import.meta.url), 'utf8'))

export function courseLevel(level: 'a1' | 'a2' | 'b1' | 'b2'): LevelContent {
  const index = LevelSourceSchema.parse(read(`${level}/index.json`))
  return { id: level, from: 'it', to: 'de', level: index.level, title: index.title, version: index.version, units: index.units.map((u) => UnitFileSchema.parse(read(`${level}/${u.id}.json`))) }
}

export const wholeCourse = (): readonly LevelContent[] => [courseLevel('a1'), courseLevel('a2'), courseLevel('b1'), courseLevel('b2')]

export const verb = (id: string, term: string, preposition: string | undefined, governed: 'accusative' | 'dative', examples: readonly Example[], extra: { readonly reflexive?: boolean; readonly participle?: string } = {}): LessonItem => ({
  id,
  kind: 'word',
  pos: 'verb',
  term,
  meaning: `significato di ${term}`,
  level: 'A2',
  examples: examples.map((e) => ({ ...e })),
  governs: preposition === undefined ? { case: governed } : { case: governed, preposition },
  ...extra,
})

export const says = (text: string, translation = 'una frase'): Example => ({ text, translation })

export function levelWith(items: readonly LessonItem[], exercises: readonly Exercise[] = [], to: 'de' | 'nl' = 'de'): LevelContent {
  const lesson: Lesson = { id: 'lezione', title: 'Lezione', canDo: 'So farlo.', topic: 'personal', grammar: 'verbi', intro: { text: 'Regola.', examples: [says('Ich warte.'), says('Du wartest.')] }, items: [...items], exercises: [...exercises] }
  return { id: 'a2', from: 'it', to, level: 'A2', title: 'A2', version: '1.0.0', units: [{ schemaVersion: 2, pair: `it-${to}`, level: 'A2', id: 'unita', title: 'Unità', lessons: [lesson] }] }
}
