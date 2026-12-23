/**
 * The grammar spine of a pair: the ordered list of the grammar points a course teaches, each with a stable
 * tag, a label in the known language and the tags it depends on. `content/<pair>/grammar.json`. A lesson
 * (and, for one that recycles another point, an exercise) names a point by its tag, so mistakes can be
 * grouped by point whatever the wording of the lesson's own `grammar` text.
 *
 * Reading is tolerant: a tag is only an id, and a phone never checks it against the spine. Writing is
 * strict, for a pair that has a spine: see `checks/grammar.ts`.
 */
import { z } from 'zod'
import { CONTENT_SCHEMA_VERSION, ContentIdSchema, PairIdSchema, text } from './common.js'

/** A stable tag such as `noun-plurals`. */
export const GrammarTagSchema = ContentIdSchema
export type GrammarTag = z.infer<typeof GrammarTagSchema>

export const GrammarPointSchema = z.strictObject({
  tag: GrammarTagSchema,
  /** The label the learner sees, in the known language. */
  label: text,
  /** The tags that must be introduced in an earlier lesson. */
  dependsOn: z.array(GrammarTagSchema),
})
export type GrammarPoint = z.infer<typeof GrammarPointSchema>

export const GrammarSpineSchema = z.strictObject({
  schemaVersion: z.literal(CONTENT_SCHEMA_VERSION),
  pair: PairIdSchema,
  points: z.array(GrammarPointSchema).min(1),
})
export type GrammarSpine = z.infer<typeof GrammarSpineSchema>
