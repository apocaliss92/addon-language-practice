/**
 * The id of a word that comes from the free dictionary and not from our modules:
 * `wd.<language>.<lemma>.<part of speech>.<entry number>`, as `wd.de.hund.n.1`. The lemma is spelled the way
 * a content id spells it; the entry number is the source's own count of the entries of that lemma and part
 * of speech (`0` for a word the source lists without an entry). A dot is not allowed in a content id, so a
 * dictionary id can never be mistaken for an item of a module, is never in an ids lock and is never moved
 * by an id map.
 */
import { lemmaSlug } from '../content/id-format.js'

export const DICTIONARY_ID_PREFIX = 'wd.'
/** The longest lemma part an id carries, so `<id>:<facet>` always fits a card id. */
export const MAX_KEY_SLUG = 60

export const DICT_POS = ['noun', 'verb', 'adjective', 'adverb', 'pronoun', 'numeral', 'preposition', 'conjunction', 'interjection', 'proper-noun', 'phrase', 'other'] as const
export type DictPos = (typeof DICT_POS)[number]

const POS_CODE: Readonly<Record<DictPos, string>> = {
  noun: 'n',
  verb: 'v',
  adjective: 'adj',
  adverb: 'adv',
  pronoun: 'pro',
  numeral: 'num',
  preposition: 'pre',
  conjunction: 'con',
  interjection: 'int',
  'proper-noun': 'nam',
  phrase: 'phr',
  other: 'x',
}

export function wikdictKey(language: string, headword: string, pos: DictPos, entryNumber: number): string {
  return `${DICTIONARY_ID_PREFIX}${language}.${lemmaSlug(headword).slice(0, MAX_KEY_SLUG)}.${POS_CODE[pos]}.${entryNumber}`
}

const KEY = /^wd\.[a-z]{2}\.[a-z0-9][a-z0-9-]*\.[a-z]{1,3}\.\d{1,3}$/

export const isDictionaryId = (id: string): boolean => KEY.test(id)
