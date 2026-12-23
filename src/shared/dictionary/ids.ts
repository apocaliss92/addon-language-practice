/**
 * The id of a word that comes from the free dictionary and not from our modules:
 * `wd.<language>.<lemma>.<mark>`, as `wd.de.hund.k3x9ab2`. The lemma is spelled the way a content id
 * spells it and is there to be read. What tells two entries apart is the mark: a short hash the builder
 * takes from the entry's own name in the source (its headword as written, the source's part of speech and
 * the source's entry number). Nothing we decide is in the id: not the part of speech we read for the
 * entry, which a later build may name otherwise, and not which other entries a dump holds. A lemma alone
 * cannot tell entries apart: `Maße` and `Masse`, `sie` and `Sie`, the demonstrative and the relative `der`
 * all spell the same lemma.
 *
 * What the id does depend on is the source's name for the entry, so it moves when the source renames or
 * renumbers the entry. And about one word in twenty (more in English) is listed by the source with
 * translations and no entry: its mark is taken from the language and the headword, and it becomes another
 * id the day a later dump gives that word an entry. A word in review under the old id then keeps its card
 * and the text stored with it, and its page is no longer found.
 *
 * A dot is not allowed in a content id, so a dictionary id can never be mistaken for an item of a module,
 * is never in an ids lock and is never moved by an id map.
 */
import { lemmaSlug } from '../content/id-format.js'

export const DICTIONARY_ID_PREFIX = 'wd.'
/** The longest lemma part an id carries, so `<id>:<facet>` always fits a card id. */
export const MAX_KEY_SLUG = 60

export const DICT_POS = ['noun', 'verb', 'adjective', 'adverb', 'pronoun', 'article', 'numeral', 'preposition', 'conjunction', 'interjection', 'proper-noun', 'phrase', 'other'] as const
export type DictPos = (typeof DICT_POS)[number]

/** How long the mark of an entry is: seven characters of base 36. */
export const KEY_MARK_LENGTH = 7

export function wikdictKey(language: string, headword: string, mark: string): string {
  return `${DICTIONARY_ID_PREFIX}${language}.${lemmaSlug(headword).slice(0, MAX_KEY_SLUG)}.${mark}`
}

const KEY = new RegExp(`^wd\\.[a-z]{2}\\.[a-z0-9][a-z0-9-]*\\.[a-z0-9]{${KEY_MARK_LENGTH}}$`)

export const isDictionaryId = (id: string): boolean => KEY.test(id)
