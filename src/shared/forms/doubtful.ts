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
  plural: new Set([
    // Pizzas / Pizzen, Konten / Kontos, Balkone / Balkons.
    ...['Pizza', 'Konto', 'Balkon', 'Karton', 'Parfüm', 'Zahnpasta', 'Denkmal', 'Geschmack', 'Park', 'Schal', 'Stau', 'Thema', 'Risiko', 'Visum', 'Wort', 'Taxi', 'Onkel'],
    // A second plural the dictionaries list beside the stored one: Münder / Munde, Motoren / Motore, Lager / Läger, Picknicks / Picknicke, Briefkästen / Briefkasten, Läden / Laden.
    ...['Mund', 'Motor', 'Lager', 'Picknick', 'Briefkasten', 'Laden'],
    // A second plural by region or in everyday speech: Jungen / Jungs, Dinge / Dinger, Cremes / Cremen, Wagen / Wägen.
    ...['Junge', 'Ding', 'Creme', 'Sonnencreme', 'Krankenwagen'],
    // After a number the word stays as it is: `drei Euro`, `zwei Stück`, `zehn Grad`, `zwei Glas Wein`, `drei Paar Schuhe`, `zwei Bier`, `zwei Kaffee`.
    ...['Euro', 'Cent', 'Gramm', 'Kilo', 'Stück', 'Grad', 'Glas', 'Paar', 'Bier', 'Kaffee', 'Tee'],
  ]),
  comparative: new Set([
    // nasser / nässer, gesünder / gesunder.
    ...['nass', 'glatt', 'schmal', 'gesund', 'ungesund'],
    // The `e` of the ending may go: trockener / trockner, sauberer / saubrer, leckerer / leckrer, sicherer / sichrer.
    ...['trocken', 'sauber', 'lecker', 'sicher'],
    // weniger / minder.
    'wenig',
  ]),
}

/**
 * Verbs that make the perfect with both auxiliaries, by meaning, by object or by region: the auxiliary is written and
 * only the participle is asked. `Er ist nach Rom gefahren` and `er hat den Bus gefahren`, `ist geflogen` and
 * `hat die Maschine geflogen`, `ich habe gefroren` and `der See ist gefroren`, `ist gelaufen` and `hat sich eine Blase gelaufen`.
 */
export const EITHER_AUXILIARY: ReadonlySet<string> = new Set(['schwimmen', 'tauchen', 'klettern', 'joggen', 'stehen', 'liegen', 'sitzen', 'hängen', 'fahren', 'fliegen', 'frieren', 'laufen'])

/** Nouns whose plural is written in the content and hardly ever said: the months and the days of the week (`jeden Mittwoch`, `mittwochs`). */
export const RARE_PLURALS: ReadonlySet<string> = new Set([
  ...['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'],
  ...['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'],
])
