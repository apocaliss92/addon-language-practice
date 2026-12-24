import type { Language } from '../content-schema.js'

/** What a form card says in the known language. Here and not in the app's strings, like the texts of the sentence cards. */
export interface FormTexts {
  /** What is asked, with the word and its meaning. `they` tells the `sie` of the plural from `she`. */
  readonly present: (lemma: string, meaning: string, they: boolean) => string
  readonly perfect: (lemma: string, meaning: string, choose: boolean) => string
  readonly preterite: (lemma: string, meaning: string) => string
  readonly plural: (meaning: string) => string
  readonly comparative: (meaning: string) => string
  /** Why, after the answer: only stored forms, put side by side. */
  readonly whyPresent: (lemma: string, forms: string) => string
  readonly whyPerfect: (lemma: string, auxiliary: string, form: string) => string
  readonly whyPreterite: (lemma: string, preterite: string, perfect: string | null) => string
  readonly whyPlural: string
  readonly whyComparative: (adjective: string, superlative: string | null) => string
}

const IT: FormTexts = {
  present: (lemma, meaning, they) => `Presente di «${lemma}»${they ? ', «loro»' : ''}: ${meaning}`,
  perfect: (lemma, meaning, choose) => `Perfekt di «${lemma}»${choose ? ', con «hat» o «ist»' : ''}: ${meaning}`,
  preterite: (lemma, meaning) => `Präteritum di «${lemma}»: ${meaning}`,
  plural: (meaning) => `Plurale: ${meaning}`,
  comparative: (meaning) => `Comparativo: ${meaning}`,
  whyPresent: (lemma, forms) => `«${lemma}» al presente: ${forms}.`,
  whyPerfect: (lemma, auxiliary, form) => `«${lemma}» fa il Perfekt con «${auxiliary}»: ${form}.`,
  whyPreterite: (lemma, preterite, perfect) => `«${lemma}» al Präteritum: ${preterite}${perfect === null ? '' : `. Al Perfekt: ${perfect}`}.`,
  whyPlural: 'Al plurale l’articolo è sempre «die».',
  whyComparative: (adjective, superlative) => (superlative === null ? `Comparativo di «${adjective}».` : `Il superlativo è «${superlative}».`),
}

const EN: FormTexts = {
  present: (lemma, meaning, they) => `Present of “${lemma}”${they ? ', “they”' : ''}: ${meaning}`,
  perfect: (lemma, meaning, choose) => `Perfekt of “${lemma}”${choose ? ', with “hat” or “ist”' : ''}: ${meaning}`,
  preterite: (lemma, meaning) => `Präteritum of “${lemma}”: ${meaning}`,
  plural: (meaning) => `Plural: ${meaning}`,
  comparative: (meaning) => `Comparative: ${meaning}`,
  whyPresent: (lemma, forms) => `“${lemma}” in the present: ${forms}.`,
  whyPerfect: (lemma, auxiliary, form) => `“${lemma}” makes the Perfekt with “${auxiliary}”: ${form}.`,
  whyPreterite: (lemma, preterite, perfect) => `“${lemma}” in the Präteritum: ${preterite}${perfect === null ? '' : `. In the Perfekt: ${perfect}`}.`,
  whyPlural: 'In the plural the article is always “die”.',
  whyComparative: (adjective, superlative) => (superlative === null ? `Comparative of “${adjective}”.` : `The superlative is “${superlative}”.`),
}

/** The texts in the known language; in English for a course written in a language that has none here yet. */
export const formTexts = (known: Language): FormTexts => (known === 'it' ? IT : EN)
