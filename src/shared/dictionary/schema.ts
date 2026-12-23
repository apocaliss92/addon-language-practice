/**
 * What the dictionary routes take and answer. The hub merges two sources: our own reviewed items (`own`),
 * which win on the same word, and the free dictionary pack (`wikdict`). A word that is in neither is not
 * in the dictionary: nothing translates it on the fly.
 */
import { z } from 'zod'
import { ExampleSchema, LanguageSchema, LevelSchema, PairIdSchema, splitPair } from '../content/common.js'
import { GenderSchema, ItemSchema } from '../content/item.js'
import { DICT_POS } from './ids.js'
import { ReviewWordSchema } from './review-words.js'
import { DictionarySourceSchema } from './sources.js'

export const MAX_QUERY = 64
export const MAX_PAGE = 50
export const DEFAULT_PAGE = 20
/** How far a search can be paged: past this the learner should type another letter. */
export const MAX_OFFSET = 500

const inPair = (value: { readonly pair: string; readonly lang: string }): boolean => {
  const parts = splitPair(value.pair)
  return parts !== null && (parts.from === value.lang || parts.to === value.lang)
}

/** `GET dictionary/search?pair=it-de&lang=de&q=fuhr&offset=0&limit=20`. `lang` is the language the learner types in: one of the pair's two. */
export const SearchQuerySchema = z
  .object({
    pair: PairIdSchema,
    lang: LanguageSchema,
    q: z.string().trim().min(1).max(MAX_QUERY),
    offset: z.coerce.number().int().min(0).max(MAX_OFFSET).default(0),
    limit: z.coerce.number().int().min(1).max(MAX_PAGE).default(DEFAULT_PAGE),
  })
  .refine(inPair, 'lang is one of the two languages of the pair')
export type SearchQuery = z.infer<typeof SearchQuerySchema>

/** `GET dictionary/word?pair=it-de&id=wd.de.fahren.k3x9ab2` (or the id of one of our items, `hund`). */
export const WordQuerySchema = z.object({ pair: PairIdSchema, id: z.string().min(1).max(100).regex(/^[a-z0-9][a-z0-9.-]*$/) })
export type WordQuery = z.infer<typeof WordQuerySchema>

export const DictPosSchema = z.enum(DICT_POS)
export const SourceIdSchema = z.enum(['own', 'wikdict'])
/** How a result was found: the word as typed (case aside), the word but for accents, one of its inflected forms, or a word that starts with what was typed. */
/** `form-accent`: what was typed is one of the word's forms only once accents are set aside (`fuhre` for `führe`), so it is not said to BE a form. */
export const MATCHES = ['exact', 'accent', 'form', 'form-accent', 'prefix'] as const
export const MatchSchema = z.enum(MATCHES)
export type Match = z.infer<typeof MatchSchema>

/** `archaic`: the source marks the sense as no longer in use. It is listed last and is never what a review card asks. */
export const SenseSchema = z.object({ gloss: z.string().nullable(), translations: z.array(z.string()), archaic: z.literal(true).optional() })
export type Sense = z.infer<typeof SenseSchema>

export const FORM_KEYS = ['plural', 'genitive', 'present', 'preterite', 'participle'] as const
export const FormsSchema = z.partialRecord(z.enum(FORM_KEYS), z.string())
export type Forms = z.infer<typeof FormsSchema>

export const SearchHitSchema = z.object({
  /** What `dictionary/word` takes: the id of our item, or the dictionary's. */
  id: z.string(),
  source: SourceIdSchema,
  /** The language of `head`. One of our items found through its meaning is in the learned language. */
  lang: LanguageSchema,
  head: z.string(),
  pos: DictPosSchema.nullable(),
  genders: z.array(GenderSchema),
  /** The first translations, as one line. */
  gloss: z.string(),
  /** The level of our item; null for a dictionary word. */
  level: LevelSchema.nullable(),
  match: MatchSchema,
  /** True when every sense of the word is one no longer in use (`Gift` as a present): to be shown as such. */
  archaic: z.literal(true).optional(),
})
export type SearchHit = z.infer<typeof SearchHitSchema>

/**
 * The pack of the language searched, on this hub: `ready` (open), `absent` (none installed: our own words
 * answer), `damaged` (installed, but refused at start or closed because it could not be read: our own words
 * answer until the operator replaces it and restarts the addon). Only `ready` makes an empty result mean
 * "no such word".
 */
export const PACK_STATES = ['ready', 'absent', 'damaged'] as const
export const PackStateSchema = z.enum(PACK_STATES)
export type PackState = z.infer<typeof PackStateSchema>

export const SearchReplySchema = z.object({
  hits: z.array(SearchHitSchema),
  /** The `offset` of the next page, or null when there is none. */
  nextOffset: z.number().int().nullable(),
  /** False while the full dictionary of this language is not answering on the hub: the hits are our own words only, and an empty list does not mean the word does not exist. `pack` says why. */
  full: z.boolean(),
  pack: PackStateSchema,
  /**
   * Whether the dictionary of this language knows inflected forms. False (Italian and English: the source has none) means a
   * form (`vado`, `went`, `parenti`) finds nothing although its base form is there: with no hit the app says "no entry for
   * this form, try the base form", never "no such word".
   */
  inflected: z.boolean(),
})
export type SearchReply = z.infer<typeof SearchReplySchema>

/** A false friend: a word of the learned language that looks like one of the known language and means something else. */
export const FalseFriendSchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
  /** The word in the learned language, without its article (`kalt`). */
  word: z.string().min(1),
  /** The word of the known language it looks like (`caldo`). */
  looksLike: z.string().min(1),
  /** What `word` means, in the known language (`freddo`). */
  means: z.string().min(1),
  /** How `looksLike` is said in the learned language (`warm, heiß`). */
  said: z.string().min(1),
  /** True when the two words overlap in some sense, so the warning is not the whole truth: to be checked by a native speaker before it is shown as certain. */
  doubt: z.boolean().optional(),
  /** Where the two words do overlap, in each language the app speaks: shown in the language of the screen. */
  note: z.strictObject({ it: z.string().min(1), en: z.string().min(1) }).optional(),
})
export type FalseFriend = z.infer<typeof FalseFriendSchema>

/** A false friend as the list gives it: with the id of the page of its word (one of our items, else the dictionary entry), null when the hub has no page for it. */
export const FalseFriendEntrySchema = FalseFriendSchema.extend({ wordId: z.string().nullable() })
export type FalseFriendEntry = z.infer<typeof FalseFriendEntrySchema>

export const FalseFriendsFileSchema = z.strictObject({ schemaVersion: z.literal(1), pair: PairIdSchema, entries: z.array(FalseFriendSchema) })
export type FalseFriendsFile = z.infer<typeof FalseFriendsFileSchema>

export { MAX_REVIEW_MEANING, MAX_REVIEW_TERM, ReviewWordSchema, type ReviewWord } from './review-words.js'

export const IdiomRefSchema = z.object({ id: z.string(), term: z.string(), meaning: z.string(), level: LevelSchema })
export type IdiomRef = z.infer<typeof IdiomRefSchema>

export const WordPageSchema = z.object({
  id: z.string(),
  source: SourceIdSchema,
  lang: LanguageSchema,
  head: z.string(),
  pos: DictPosSchema.nullable(),
  genders: z.array(GenderSchema),
  forms: FormsSchema,
  senses: z.array(SenseSchema),
  /** Our item, whole, when the word is one of ours: level, forms, examples as the lessons have them. */
  item: ItemSchema.nullable(),
  level: LevelSchema.nullable(),
  examples: z.array(ExampleSchema),
  /**
   * The review card ids of the word (`hund:recognise`, `wd.de.fahren.k3x9ab2:recognise`). For one of our items, present in the
   * learner's cards means "already in review"; for a dictionary word the app asks `isWordInReview(progress, id, reviewWord.term)`,
   * because a removed word keeps its card and the stored term is part of the identity. Empty for a word that cannot be reviewed
   * (one of the known language).
   */
  reviewKeys: z.array(z.string()),
  /** What to store with the card when a dictionary word is added to review; null for our items (the modules hold them) and for a word that cannot be reviewed. */
  reviewWord: ReviewWordSchema.nullable(),
  /** For one of our words: what the free dictionary adds about the same headword. */
  more: z.array(SenseSchema),
  /** Our idioms that contain the word. */
  idioms: z.array(IdiomRefSchema),
  falseFriend: FalseFriendSchema.nullable(),
  /** The source to credit under the page: the id of an entry of `dictionary/sources`, null when everything shown is ours. */
  credit: z.string().nullable(),
})
export type WordPage = z.infer<typeof WordPageSchema>

export const WordReplySchema = z.discriminatedUnion('found', [
  z.object({ found: z.literal(true), word: WordPageSchema, full: z.boolean(), pack: PackStateSchema }),
  /** `full: false` says the dictionary is not answering (`pack` says why), which is not the same as "no such word". */
  z.object({ found: z.literal(false), full: z.boolean(), pack: PackStateSchema }),
])
export type WordReply = z.infer<typeof WordReplySchema>

/** `GET dictionary/false-friends?pair=it-de`: the whole list of the pair, small enough to keep on the phone, so a review card can warn after the answer without the hub. */
export const FalseFriendsReplySchema = z.object({ entries: z.array(FalseFriendEntrySchema) })
export type FalseFriendsReply = z.infer<typeof FalseFriendsReplySchema>

/** `GET dictionary/sources`: what the "Fonti" page shows. `packs` are the dictionaries installed on this hub, with the date of the source files each was built from. */
export const SourcesReplySchema = z.object({
  sources: z.array(DictionarySourceSchema),
  packs: z.array(z.object({ source: z.string(), head: LanguageSchema, target: LanguageSchema, sourceDate: z.string(), entries: z.number().int() })),
})
export type SourcesReply = z.infer<typeof SourcesReplySchema>
