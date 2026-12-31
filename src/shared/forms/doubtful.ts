/**
 * The words of the course that have a second form as right as the one the content stores, by what would be asked. Asking
 * for one of them would call a right answer wrong, so they are not asked. Reviewed by hand against the stored forms;
 * a word added to the course with two right forms belongs here.
 */
import type { FormKind } from './form-cards.js'

export const TWO_RIGHT_FORMS: Readonly<Record<FormKind, ReadonlySet<string>>> = {
  // backst / bäckst; ich handle / handele, and the like. `erschrecken` is two verbs: ich bin erschrocken, er hat mich erschreckt.
  present: new Set(['backen', 'handeln', 'zweifeln', 'bezweifeln', 'lagern', 'erweitern', 'erschrecken', 'hinauszögern', 'verschlüsseln', 'ansiedeln']),
  // The perfect of a modal verb is normally made with its infinitive (hat kommen können), not with the stored participle; gesendet / gesandt, angewendet / angewandt.
  perfect: new Set(['können', 'müssen', 'dürfen', 'sollen', 'wollen', 'senden', 'wenden', 'anwenden', 'einwenden', 'erschrecken']),
  // backte / buk, sendete / sandte.
  preterite: new Set(['backen', 'senden', 'wenden', 'anwenden', 'einwenden', 'erschrecken']),
  plural: new Set([
    // Pizzas / Pizzen, Konten / Kontos, Balkone / Balkons.
    ...['Pizza', 'Konto', 'Balkon', 'Karton', 'Parfüm', 'Zahnpasta', 'Denkmal', 'Geschmack', 'Park', 'Schal', 'Stau', 'Thema', 'Risiko', 'Visum', 'Wort', 'Taxi', 'Onkel'],
    // A second plural the dictionaries list beside the stored one: Motoren / Motore, Lager / Läger, Picknicks / Picknicke, Briefkästen / Briefkasten, Läden / Laden,
    // Streiks / Streike, Schwäger / Schwager, Passwörter / Passworte, Labore / Labors, Abonnements / Abonnemente, Leitzinsen / Leitzinse.
    // `Mund` is asked: its other plurals are marked rare or poetic, and a second form counts only when a dictionary lists it unmarked.
    ...['Motor', 'Lager', 'Picknick', 'Briefkasten', 'Laden', 'Streik', 'Schwager', 'Passwort', 'Labor', 'Abonnement', 'Leitzins'],
    // Nachlässe / Nachlasse, Vorworte / Vorwörter, Äcker / Acker (as a measure), Hochwasser / Hochwässer (Austria).
    ...['Nachlass', 'Vorwort', 'Acker', 'Hochwasser'],
    // Stereotype / Stereotypen, Kommas / Kommata, Lexika / Lexiken, Kulturschocks / Kulturschocke.
    ...['Stereotyp', 'Komma', 'Lexikon', 'Kulturschock'],
    // Fazits / Fazite.
    ...['Fazit'],
    // A second plural by region or in everyday speech: Jungen / Jungs, Dinge / Dinger, Cremes / Cremen, Wagen / Wägen (so Kinderwagen), Waggons / Waggone.
    ...['Junge', 'Ding', 'Creme', 'Sonnencreme', 'Krankenwagen', 'Lastwagen', 'Kinderwagen', 'Waggon'],
    // After a number the word stays as it is: `drei Euro`, `zwei Stück`, `zehn Grad`, `drei Paar Schuhe`, `zwei Bier`, `zwei Kaffee`, `zehn Prozent`.
    // `Glas` is asked: the card writes the article (`die ___`), and with it only `Gläser` is right.
    ...['Euro', 'Cent', 'Gramm', 'Kilo', 'Stück', 'Grad', 'Paar', 'Bier', 'Kaffee', 'Tee', 'Prozent'],
  ]),
  comparative: new Set([
    // nasser / nässer, gesünder / gesunder, blasser / blässer.
    ...['nass', 'glatt', 'schmal', 'gesund', 'ungesund', 'blass'],
    // The `e` of the ending may go where a dictionary lists both: sauberer / saubrer, leckerer / leckrer, sicherer / sichrer, bitterer / bittrer.
    // `trocken` is asked like `offen` and `selten`: no dictionary lists `trockner`. So is `wenig`: `minder` is a word of its own.
    ...['sauber', 'lecker', 'sicher', 'bitter'],
  ]),
}

/**
 * Verbs that make the perfect with both auxiliaries, by meaning, by object or by region: the auxiliary is written and
 * only the participle is asked. `Er ist nach Rom gefahren` and `er hat den Bus gefahren`, `ist geflogen` and
 * `hat die Maschine geflogen`, `ich habe gefroren` and `der See ist gefroren`, `ist gelaufen` and `hat sich eine Blase gelaufen`.
 */
export const EITHER_AUXILIARY: ReadonlySet<string> = new Set([
  ...['schwimmen', 'tauchen', 'klettern', 'joggen', 'stehen', 'gegenüberstehen', 'liegen', 'sitzen', 'hängen', 'fahren', 'fliegen', 'frieren', 'laufen'],
  // `Das Eis ist geschmolzen` and `die Sonne hat das Eis geschmolzen`, `das Haus ist verbrannt` and `er hat den Brief verbrannt`, `hat` or `ist gesurft`.
  ...['schmelzen', 'verbrennen', 'surfen'],
  // `Das Gespräch ist gut verlaufen` and `wir haben uns verlaufen`, `hat die Stelle angetreten` and `ist zum Wettkampf angetreten`,
  // `ein Feuer ist ausgebrochen` and `er hat einen Stein aus der Mauer ausgebrochen`.
  ...['verlaufen', 'antreten', 'ausbrechen'],
  // `Die Firma hat eingelenkt` and `das Auto ist in die Straße eingelenkt`.
  ...['einlenken'],
  // `hat expandiert` and `ist expandiert`, `ist geschrumpft` and `hat geschrumpft`: the DWDS lists both.
  ...['expandieren', 'schrumpfen'],
  // `Die Wunde ist geheilt` and `der Arzt hat ihn geheilt`.
  ...['heilen'],
  // `Er ist ausgezogen` (moved out) and `er hat den Mantel ausgezogen`; `hat` or, in the south, `ist leer gestanden`, like `stehen`.
  ...['ausziehen', 'leer stehen'],
  // `Sie hat in der Zeitung geblättert` and `die Farbe ist von der Wand geblättert`.
  ...['blättern'],
  // `Wir haben auf das Jubiläum angestoßen` and `er ist mit dem Kopf angestoßen`.
  ...['anstoßen'],
  // `Er hat den Brief zerrissen` and `das Seil ist zerrissen`, `er hat Hasen gejagt` and `er ist durch die Straßen gejagt`.
  ...['zerreißen', 'jagen'],
])

/**
 * Nouns whose plural is written in the content and hardly ever said: the months and the days of the week (`jeden Mittwoch`,
 * `mittwochs`), and the nouns whose own meaning tells the learner they are nearly always singular (`Herkünfte`, `Verbräuche`).
 */
export const RARE_PLURALS: ReadonlySet<string> = new Set([
  ...['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'],
  ...['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'],
  ...['Wirklichkeit', 'Sicherheit', 'Himmel', 'Vergangenheit', 'Klimawandel', 'Erwärmung', 'Verbrauch', 'Anzahl', 'Zunahme', 'Sonnenenergie', 'Windkraft'],
  ...['Erdöl', 'Atomkraft', 'Nahverkehr', 'Trockenheit', 'Spam', 'Privatsphäre', 'Betrug', 'Mitte', 'Gastfreundschaft', 'Herkunft'],
  ...['Einsamkeit', 'Verzweiflung'],
  ...['Verdacht', 'Flucht', 'Inflation', 'Nachfrage', 'Gedächtnis', 'Abitur'],
  ...['Teilnahme', 'Suche', 'Dauer', 'Service', 'Verständnis', 'Einigung'],
  ...['Kunst', 'Literatur', 'Applaus', 'Ehrgeiz'],
  ...['Bevölkerung', 'Einwanderung', 'Politik', 'Integration', 'Gleichberechtigung', 'Gerechtigkeit', 'Toleranz', 'Gewalt', 'Würde', 'Frieden'],
  ...['Genugtuung'],
  ...['Einarbeitung', 'Beförderung', 'Wandel', 'Fachkräftemangel', 'Kurzarbeit', 'Homeoffice', 'Eigeninitiative', 'Gleitzeit', 'Aufwand'],
  ...['Zusammenarbeit', 'Schwerkraft', 'Raumfahrt'],
  ...['Glaubwürdigkeit', 'Öffentlichkeit', 'Berichterstattung'],
  ...['Umfang', 'Wohlstand', 'Kaufkraft', 'Gefälle', 'Konjunktur', 'Förderung', 'Einführung', 'Abschaffung'],
  ...['Nervosität', 'Schwindel', 'Müdigkeit', 'Ohnmacht', 'Erholung', 'Ausgleich', 'Achtsamkeit', 'Vorsorge'],
  ...['Einverständnis', 'Bundestag'],
  ...['Handhabung', 'Infrastruktur', 'Zubehör', 'Schadsoftware'],
  ...['Wohnraum', 'Stadtplanung', 'Nutzung', 'Stadtrand', 'Lebensqualität', 'Zuzug', 'Eigenbedarf'],
  ...['Einweihung'],
  // Nearly always singular: the belonging, and the tone people take with each other.
  ...['Zugehörigkeit', 'Umgangston'],
  // The plural is rare or means something else (Herrschaften: ladies and gentlemen).
  ...['Erlaubnis', 'Wiedervereinigung', 'Herrschaft'],
  // Hardly ever said in the plural.
  ...['Überblick', 'Abschied', 'Gewissen'],
  // The dictionary marks the plural rare: `Frühstücke`.
  'Frühstück',
])

/** Adjectives whose comparative is written in the content and hardly ever said: the dictionary marks it rare (`bereiter`, `erleichterter`, `machbarer`, `freiwilliger`). */
export const RARE_COMPARATIVES: ReadonlySet<string> = new Set(['bereit', 'erleichtert', 'verantwortlich', 'anonym', 'süchtig', 'machbar', 'freiwillig', 'unerklärlich', 'wörtlich', 'geheim', 'unschuldig', 'pflegebedürftig', 'barrierefrei', 'denkbar', 'bezahlbar', 'ländlich', 'städtisch'])

/**
 * Adjectives with two superlatives as right as each other (`am genauesten`, `am genausten`; `am unerwartetsten`, `am unerwartetesten`). The superlative is never asked, only written
 * under the comparative; for these it is left out, as the perfect of `senden` is under its preterite.
 */
export const TWO_RIGHT_SUPERLATIVES: ReadonlySet<string> = new Set(['genau', 'ungenau', 'unerwartet', 'gezielt', 'barrierefrei'])
