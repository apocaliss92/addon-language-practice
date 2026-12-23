/**
 * The id of a word that comes from the free dictionary and not from our modules:
 * `wd.<language>.<lemma>.<part of speech>.<mark>`, as `wd.de.hund.n.k3x9ab2`. The lemma is spelled the way
 * a content id spells it and the part of speech is ours; both are there to be read. What tells two entries
 * apart is the mark: a short hash the builder takes from the entry's own name in the source (its headword
 * as written, the source's part of speech and the source's entry number), so the id depends on the entry
 * alone and never on which other entries a dump holds. A lemma alone cannot do that: `Maße` and `Masse`,
 * `sie` and `Sie`, the demonstrative and the relative `der` all spell the same lemma and part of speech.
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

const POS_CODE: Readonly<Record<DictPos, string>> = {
  noun: 'n',
  verb: 'v',
  adjective: 'adj',
  adverb: 'adv',
  pronoun: 'pro',
  article: 'art',
  numeral: 'num',
  preposition: 'pre',
  conjunction: 'con',
  interjection: 'int',
  'proper-noun': 'nam',
  phrase: 'phr',
  other: 'x',
}

/** How long the mark of an entry is: seven characters of base 36. */
export const KEY_MARK_LENGTH = 7

export function wikdictKey(language: string, headword: string, pos: DictPos, mark: string): string {
  return `${DICTIONARY_ID_PREFIX}${language}.${lemmaSlug(headword).slice(0, MAX_KEY_SLUG)}.${POS_CODE[pos]}.${mark}`
}

const KEY = /^wd\.[a-z]{2}\.[a-z0-9][a-z0-9-]*\.[a-z]{1,3}\.[a-z0-9]{1,8}$/

export const isDictionaryId = (id: string): boolean => KEY.test(id)
