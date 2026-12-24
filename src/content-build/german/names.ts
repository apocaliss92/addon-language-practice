/**
 * What tells a German proper name from a common noun in a text. A person's name stands without an article;
 * a place is, somewhere in the story, said to be somewhere (`in Bremen`, `in der Gartenstraße`).
 */
export interface NameRules {
  /** The words a person's name never follows directly. */
  readonly articles: ReadonlySet<string>
  /** The words that put something in a place; an article may stand between one of them and the name. */
  readonly placeWords: ReadonlySet<string>
}

const ARTICLES = ['der', 'die', 'das', 'den', 'dem', 'des', 'ein', 'eine', 'einen', 'einem', 'einer', 'eines', 'kein', 'keine', 'keinen', 'keinem', 'keiner', 'keines'] as const
const PLACE_WORDS = ['in', 'im', 'ins', 'nach', 'aus', 'von', 'vom', 'zu', 'zum', 'zur', 'bei', 'beim', 'an', 'am', 'auf', 'über', 'durch', 'bis'] as const

export const GERMAN_NAMES: NameRules = { articles: new Set(ARTICLES), placeWords: new Set(PLACE_WORDS) }
