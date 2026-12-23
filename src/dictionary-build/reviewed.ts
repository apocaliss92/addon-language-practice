/**
 * The reviewed list of what the source gets wrong: `data/reviewed.json`. The builder never corrects a
 * translation by hand; a person who finds a wrong one adds a line here, with the reason, and the next build
 * leaves it out. Two kinds of line:
 *
 * - with `translation` and `target`: that translation of that headword is left out of the pack
 *   `<lang>-<target>` (a sense left with none goes, and so does an entry left with no sense);
 * - without them: the word is left out of every pack of its language, as a headword and as a whole word of
 *   a longer one (`cazzo`, and `cazzo di`; never `cazzotto`). It is for a vulgar word the source gives no
 *   gloss for, so the rule that reads glosses cannot see it.
 */
import { z } from 'zod'
import { LanguageSchema, type Language } from '../shared/content/common.js'

export const ReviewedLineSchema = z
  .strictObject({
    lang: LanguageSchema,
    word: z.string().min(1),
    target: LanguageSchema.optional(),
    translation: z.string().min(1).optional(),
    why: z.string().min(1),
  })
  .refine((line) => (line.target === undefined) === (line.translation === undefined), 'target and translation go together')
export type ReviewedLine = z.infer<typeof ReviewedLineSchema>

export const ReviewedFileSchema = z.strictObject({ schemaVersion: z.literal(1), deny: z.array(ReviewedLineSchema) })
export type ReviewedFile = z.infer<typeof ReviewedFileSchema>

export interface Reviewed {
  /** Whether the headword is left out whole: it is a listed word or has one as a whole word. */
  word(head: string): boolean
  /** Whether this translation of the headword is left out. */
  translation(head: string, translation: string): boolean
}

export const NOTHING_REVIEWED: Reviewed = { word: () => false, translation: () => false }

/** The lines that apply to one pack. */
export function reviewedFor(file: ReviewedFile, head: Language, target: Language): Reviewed {
  const words = new Set(file.deny.filter((line) => line.lang === head && line.translation === undefined).map((line) => line.word.toLowerCase()))
  const pairs = new Set(file.deny.filter((line) => line.lang === head && line.target === target && line.translation !== undefined).map((line) => `${line.word}\u0000${line.translation}`))
  return {
    word: (word) => word.toLowerCase().split(/[^\p{L}]+/u).some((token) => words.has(token)),
    translation: (word, translation) => pairs.has(`${word}\u0000${translation}`),
  }
}
