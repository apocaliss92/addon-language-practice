import type { Case, Language } from '../content-schema.js'

/** Why a preposition is right, in a language the course is written in. The app's own strings cannot be used here: the hub makes these sentences too. */
interface SentenceTexts {
  /** Each case with its article. */
  readonly cases: Readonly<Record<Case, string>>
  readonly why: (lemma: string, preposition: string, caseName: string, meaning: string) => string
}

const IT: SentenceTexts = {
  cases: { nominative: 'il nominativo', accusative: "l'accusativo", dative: 'il dativo', genitive: 'il genitivo' },
  why: (lemma, preposition, caseName, meaning) => `«${lemma}» vuole «${preposition}» e poi ${caseName}. Significa: ${meaning}.`,
}

const EN: SentenceTexts = {
  cases: { nominative: 'the nominative', accusative: 'the accusative', dative: 'the dative', genitive: 'the genitive' },
  why: (lemma, preposition, caseName, meaning) => `“${lemma}” takes “${preposition}” and then ${caseName}. It means: ${meaning}.`,
}

/** The explanation in the known language; in English for a course written in a language that has no texts here yet. */
export function whyPreposition(known: Language, lemma: string, preposition: string, governed: Case, meaning: string): string {
  const texts = known === 'it' ? IT : EN
  // A meaning that ends an abbreviation (`bei + dat.`) brings its own full stop.
  return texts.why(lemma, preposition, texts.cases[governed], meaning.replace(/\.$/, ''))
}
