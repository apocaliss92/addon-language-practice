/**
 * The words of the course that have a second form as right as the one the content stores, by what would be asked. Asking
 * for one of them would call a right answer wrong, so they are not asked. Reviewed by hand against the stored forms;
 * a word added to the course with two right forms belongs here.
 */
import type { FormKind } from './form-cards.js'

export const TWO_RIGHT_FORMS: Readonly<Record<FormKind, ReadonlySet<string>>> = {
  // backst / bäckst; ich handle / handele, and the like.
  present: new Set(['backen', 'handeln', 'zweifeln', 'lagern', 'erweitern']),
  // The perfect of a modal verb is normally made with its infinitive (hat kommen können), not with the stored participle.
  perfect: new Set(['können', 'müssen', 'dürfen', 'sollen', 'wollen']),
  // backte / buk.
  preterite: new Set(['backen']),
  // Pizzas / Pizzen, Konten / Kontos, Balkone / Balkons; after a number `drei Euro`, not `drei Euros`.
  plural: new Set(['Pizza', 'Konto', 'Balkon', 'Karton', 'Parfüm', 'Zahnpasta', 'Denkmal', 'Geschmack', 'Park', 'Schal', 'Stau', 'Thema', 'Risiko', 'Visum', 'Wort', 'Taxi', 'Onkel', 'Euro', 'Cent', 'Gramm', 'Kilo']),
  // nasser / nässer, gesünder / gesunder.
  comparative: new Set(['nass', 'glatt', 'schmal', 'gesund', 'ungesund']),
}

/** Verbs that make the perfect with both auxiliaries, by meaning or by region: the auxiliary is written and only the participle is asked. */
export const EITHER_AUXILIARY: ReadonlySet<string> = new Set(['schwimmen', 'tauchen', 'klettern', 'joggen', 'stehen', 'liegen', 'sitzen', 'hängen'])

/** Nouns whose plural is written in the content and hardly ever said: the months. */
export const RARE_PLURALS: ReadonlySet<string> = new Set(['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'])
