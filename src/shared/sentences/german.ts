/**
 * What the sentence cards need to know of German: which case the words after a gap show, which prepositions can
 * never stand before them, and, for each governing word, the prepositions somebody checked to be wrong with it.
 *
 * A preposition is offered as a wrong answer only for one of those two reasons. A word that is not in the table still
 * gets the first kind; one whose sentence shows no case either gets no card, because nothing proves the options wrong.
 */
export type PhraseCase = 'accusative' | 'dative'

const DATIVE_ONLY = ['mit', 'von', 'zu', 'nach', 'bei', 'aus'] as const
const ACCUSATIVE_ONLY = ['für', 'um', 'gegen', 'durch', 'ohne'] as const

const ACCUSATIVE_WORDS: ReadonlySet<string> = new Set(['das', 'die', 'mich', 'dich', 'ihn', 'sie', 'es', 'ein', 'kein', 'mein', 'dein', 'sein', 'unser', 'euer'])
const DATIVE_WORDS: ReadonlySet<string> = new Set(['dem', 'der', 'mir', 'dir', 'ihm', 'ihnen'])
/** Words that open a noun phrase and fit both cases: `den` is a masculine accusative or a plural dative, `ihr` a pronoun or a possessive. */
const EITHER_WORDS: ReadonlySet<string> = new Set(['den', 'uns', 'euch', 'ihr'])
/** A determiner with an ending: `meinem`, `dieser`, `eine`. */
const DETERMINER = /^(?:ein|kein|mein|dein|sein|ihr|unser|unsr|euer|eur|dies|jed|jen|welch)(em|er|en|e|es)$/
const CASE_OF_ENDING: Readonly<Record<string, PhraseCase | null>> = { em: 'dative', er: 'dative', e: 'accusative', es: 'accusative', en: null }

export interface Phrase {
  /** The case its first word shows after a preposition; null when it fits both. */
  readonly case: PhraseCase | null
}

/** The noun phrase that opens with `word`, or null when the word does not open one (`um acht`, `zu kündigen`). */
export function phraseOf(word: string): Phrase | null {
  if (!/^\p{L}+$/u.test(word)) return null
  if (ACCUSATIVE_WORDS.has(word)) return { case: 'accusative' }
  if (DATIVE_WORDS.has(word)) return { case: 'dative' }
  if (EITHER_WORDS.has(word)) return { case: null }
  const ending = DETERMINER.exec(word)?.[1]
  if (ending !== undefined) return { case: CASE_OF_ENDING[ending] ?? null }
  return /^\p{Lu}/u.test(word) ? { case: null } : null
}

/** The prepositions that cannot stand before a phrase in this case, whatever the sentence says. */
export function impossibleBefore(phrase: Phrase): readonly string[] {
  if (phrase.case === null) return []
  return phrase.case === 'accusative' ? DATIVE_ONLY : ACCUSATIVE_ONLY
}

/**
 * Per item id, prepositions that are not German with this word before ANY noun phrase that can follow its own
 * preposition, the likeliest mistakes first. Left out on purpose: another construction of the word (`sich bei jemandem
 * erkundigen`), a second accepted preposition (`sich auf eine Stelle bewerben`), and one that would only say where, when or for
 * whom (`er träumt an einem Strand`). In doubt a preposition is not written here.
 */
export const WRONG_WITH: Readonly<Record<string, readonly string[]>> = {
  abhaengig: ['zu', 'um', 'auf'],
  abraten: ['zu', 'um'],
  achten: ['an', 'um', 'zu'],
  aergern: ['auf', 'an', 'um'],
  bemuehen: ['an', 'auf', 'über'],
  beneiden: ['an', 'auf', 'über'],
  berichten: ['um', 'auf'],
  beschaeftigen: ['zu', 'um', 'über'],
  'bestehen-consist': ['von', 'zu', 'um'],
  bewerben: ['zu', 'nach', 'von'],
  boese: ['an', 'um', 'nach'],
  denken: ['zu', 'auf', 'um'],
  diskutieren: ['an', 'auf', 'nach'],
  eifersuechtig: ['von', 'an', 'um'],
  einladen: ['an', 'um', 'über'],
  enttaeuscht: ['zu', 'um', 'auf'],
  entschliessen: ['auf', 'um'],
  entschuldigen: ['an', 'zu', 'auf'],
  erinnern: ['zu', 'auf', 'um'],
  erkundigen: ['auf', 'um'],
  geeignet: ['um', 'auf', 'über'],
  gewoehnen: ['zu', 'auf', 'über'],
  gluecklich: ['an', 'um', 'auf'],
  hoffen: ['an', 'um', 'zu'],
  interessieren: ['um', 'auf', 'zu'],
  kuemmern: ['für', 'an', 'auf'],
  nachdenken: ['an', 'auf', 'um'],
  schimpfen: ['an', 'um'],
  sehnen: ['auf', 'an', 'um'],
  stolz: ['von', 'an', 'um'],
  streiten: ['zu', 'an', 'auf'],
  teilnehmen: ['zu', 'um'],
  telefonieren: ['zu', 'an', 'um'],
  traeumen: ['zu', 'um'],
  traurig: ['auf', 'an', 'zu'],
  ueberzeugen: ['um', 'über', 'auf'],
  unterhalten: ['zu', 'um', 'an'],
  verabreden: ['an', 'auf'],
  verabschieden: ['an', 'um'],
  verantwortlich: ['von', 'um', 'auf'],
  vergleichen: ['um'],
  verliebt: ['an', 'auf', 'von'],
  versoehnen: ['zu', 'an', 'um'],
  verwandt: ['an', 'um', 'auf'],
  verwechseln: ['zu', 'um'],
  verzichten: ['an', 'zu', 'um'],
  vorbereiten: ['an', 'um', 'über'],
  warten: ['an', 'um', 'über'],
  zufrieden: ['von', 'an', 'um'],
  zusammenarbeiten: ['zu', 'um', 'auf'],
  zustaendig: ['um', 'zu', 'auf'],
  zweifeln: ['zu', 'um', 'auf'],
}
