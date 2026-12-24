/**
 * What the hub lists before anything is fetched: per level the units with their size, hash and counts,
 * the idiom deck, and the placement test. The whole course's catalog stays under 100 KB.
 */
import { z } from 'zod'
import { CONTENT_SCHEMA_VERSION, LanguageSchema, LevelSchema, PairIdSchema, text } from './common.js'
import { ContentIdSchema } from './common.js'
import { FileStampSchema } from './lesson.js'
import { CatalogStoriesSchema } from './story.js'

export const CatalogUnitSchema = FileStampSchema.extend({
  id: ContentIdSchema,
  lessons: z.number().int().min(0),
  exercises: z.number().int().min(0),
  items: z.number().int().min(0),
})
export type CatalogUnit = z.infer<typeof CatalogUnitSchema>

export const CatalogLevelSchema = z.strictObject({
  pair: PairIdSchema,
  from: LanguageSchema,
  to: LanguageSchema,
  level: LevelSchema,
  title: text,
  version: z.string(),
  /** The level's own index file. */
  index: FileStampSchema,
  units: z.array(CatalogUnitSchema).min(1),
  idioms: FileStampSchema.extend({ count: z.number().int().min(1) }).nullable(),
})
export type CatalogLevel = z.infer<typeof CatalogLevelSchema>

export const CatalogSchema = z.strictObject({
  schemaVersion: z.literal(CONTENT_SCHEMA_VERSION),
  generatedAt: z.string(),
  levels: z.array(CatalogLevelSchema),
  placements: z.array(FileStampSchema.extend({ pair: PairIdSchema })),
  /** The grammar spine of each pair that has one (`<pair>/grammar.json`). */
  grammars: z.array(FileStampSchema.extend({ pair: PairIdSchema })).default([]),
  /** The stories of each pair that has some (`<pair>/stories/`). */
  stories: z.array(CatalogStoriesSchema).default([]),
})
export type Catalog = z.infer<typeof CatalogSchema>

/** The ids of a pair ever published, so a rename or a removal cannot go unnoticed. Written only by `npm run content:lock`. */
export const IdsLockSchema = z.strictObject({
  schemaVersion: z.literal(CONTENT_SCHEMA_VERSION),
  pair: PairIdSchema,
  /** Item id to its lemma: an id never changes its lemma. */
  items: z.record(ContentIdSchema, z.strictObject({ term: text })),
  lessons: z.array(ContentIdSchema),
  exercises: z.array(ContentIdSchema),
  /** Story id to the ids of its chapters: a learner's place in a story is written against them. */
  stories: z.record(ContentIdSchema, z.array(ContentIdSchema)).default({}),
  /** Ids that were published and have been taken away on purpose, with the reason. They are never reused. */
  removed: z.array(z.strictObject({ id: ContentIdSchema, reason: text })),
  /**
   * Item ids whose lemma was respelled: the old id was published, the new one carries the corrected lemma,
   * and the learner's progress moves from one to the other (through `renames` of the id map). The old id is
   * never reused.
   */
  renamed: z.array(z.strictObject({ from: ContentIdSchema, to: ContentIdSchema })).default([]),
})
export type IdsLock = z.infer<typeof IdsLockSchema>

/**
 * Progress written against the ids of the previous content version, moved once to the new ids. A target
 * of `null` means the thing has no counterpart any more (its record is dropped).
 */
export const IdMapSchema = z.strictObject({
  schemaVersion: z.literal(CONTENT_SCHEMA_VERSION),
  pair: PairIdSchema,
  /** Old word id to the new item id; its card becomes `<item>:recognise`. */
  words: z.record(z.string(), ContentIdSchema.nullable()),
  lessons: z.record(z.string(), ContentIdSchema.nullable()),
  exercises: z.record(z.string(), ContentIdSchema.nullable()),
  /** Item id to its respelled id (written by `content:lock --rename`): every card of the item, whatever its facet, moves. */
  renames: z.record(ContentIdSchema, ContentIdSchema).optional(),
})
export type IdMap = z.infer<typeof IdMapSchema>

/** The id a downloaded level is stored under: `<pair>-<level>`, as `en-it-a1`. */
export function levelIdOf(pair: string, level: string): string {
  return `${pair}-${level.toLowerCase()}`
}

/** What a device downloads for one level: the index and every unit. */
export function levelBytes(entry: CatalogLevel): number {
  return entry.index.bytes + entry.units.reduce((sum, unit) => sum + unit.bytes, 0)
}
