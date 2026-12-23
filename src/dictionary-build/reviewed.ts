/**
 * The reviewed list of what the source gets wrong: `data/reviewed.json`. The builder never corrects a
 * translation by hand; a person who finds a wrong one adds a line here, with the reason, and the next build
 * leaves it out. Two kinds of line:
 *
 * - with `translation` and `target`: that translation of that headword is left out of the pack
 *   `<lang>-<target>`, and what `instead` lists, when it is there, is written in its place. A line never
 *   takes a headword away: when the listed translation is the only one the source gives, the line carries
 *   `instead`, and a build that finds a headword emptied by a line without it stops and names the word;
 * - without them: the word is left out of every pack of its language, as a headword and as a whole word of
 *   a longer one (`cazzo`, and `cazzo di`; never `cazzotto`). It is for a vulgar word the source gives no
 *   gloss for, so the rule that reads glosses cannot see it. The word is matched as written, capitals
 *   included: `troia` leaves `Troia`, the city, and `cavallo di Troia` where they are.
 */
import { z } from 'zod'
import { LanguageSchema, type Language } from '../shared/content/common.js'

export const ReviewedLineSchema = z
  .strictObject({
    lang: LanguageSchema,
    word: z.string().min(1),
    target: LanguageSchema.optional(),
    translation: z.string().min(1).optional(),
    instead: z.array(z.string().min(1)).min(1).optional(),
    why: z.string().min(1),
  })
  .refine((line) => (line.target === undefined) === (line.translation === undefined), 'target and translation go together')
  .refine((line) => line.instead === undefined || line.translation !== undefined, 'instead replaces a translation')
export type ReviewedLine = z.infer<typeof ReviewedLineSchema>

export const ReviewedFileSchema = z.strictObject({ schemaVersion: z.literal(1), deny: z.array(ReviewedLineSchema) })
export type ReviewedFile = z.infer<typeof ReviewedFileSchema>

export interface Reviewed {
  /** Whether the headword is left out whole: it is a listed word, as written, or has one as a whole word. */
  word(head: string): boolean
  /** What is written in place of this translation of the headword (nothing, when the line has no `instead`); `null` when it stays. */
  translation(head: string, translation: string): readonly string[] | null
}

export const NOTHING_REVIEWED: Reviewed = { word: () => false, translation: () => null }

/** The lines that apply to one pack. */
export function reviewedFor(file: ReviewedFile, head: Language, target: Language): Reviewed {
  const words = new Set(file.deny.filter((line) => line.lang === head && line.translation === undefined).map((line) => line.word))
  const pairs = new Map(file.deny.filter((line) => line.lang === head && line.target === target && line.translation !== undefined).map((line) => [`${line.word}\u0000${line.translation}`, line.instead ?? []]))
  return {
    word: (word) => word.split(/[^\p{L}]+/u).some((token) => words.has(token)),
    translation: (word, translation) => pairs.get(`${word}\u0000${translation}`) ?? null,
  }
}
