/**
 * The forms of a German verb outside the indicative, as strings: Konjunktiv I (reported speech), Konjunktiv II
 * (which takes its place where Konjunktiv I looks like the indicative: `sie haben` is `sie hätten`) and the two
 * participles before a noun. `simple` and `past` are a verb without its separable prefix.
 */

/** The modal verbs: no participle of theirs stands before a noun. */
const MODALS: ReadonlySet<string> = new Set(['können', 'müssen', 'dürfen', 'sollen', 'wollen', 'mögen', 'möchten'])

/** The declined endings of an adjective. */
export const ENDINGS = ['e', 'en', 'er', 'es', 'em'] as const

/** `er komme`, `du kommest`, `ihr kommet`. The plural is the infinitive, so only `sein` has one of its own. */
export function konjunktivOne(simple: string): readonly string[] {
  if (simple === 'sein') return ['sei', 'seiest', 'seist', 'seien', 'seiet']
  const stem = simple.replace(/e?n$/, '')
  // `es handle` and `es handele` are both written; -est and -et are not in use after -el and -er
  if (/eln$/.test(simple)) return [`${stem}e`, `${stem.replace(/el$/, 'l')}e`]
  if (/ern$/.test(simple)) return [`${stem}e`]
  return ['e', 'est', 'et'].map((ending) => `${stem}${ending}`)
}

export type KonjunktivTwoKind = 'haette' | 'koennte' | 'wuerde' | 'other'

export interface KonjunktivTwo {
  readonly kind: KonjunktivTwoKind
  readonly forms: readonly string[]
}

/** Preterites in -te that change their vowel, by their ending. A longer ending stands before one it contains. */
const MIXED: readonly (readonly [string, string, KonjunktivTwoKind])[] = [
  ['hatte', 'hätte', 'haette'],
  ['konnte', 'könnte', 'koennte'],
  ['wurde', 'würde', 'wuerde'],
  ['durfte', 'dürfte', 'other'],
  ['musste', 'müsste', 'other'],
  ['mochte', 'möchte', 'other'],
  ['wusste', 'wüsste', 'other'],
  ['brachte', 'brächte', 'other'],
  ['dachte', 'dächte', 'other'],
  ['brannte', 'brennte', 'other'],
  ['kannte', 'kennte', 'other'],
  ['nannte', 'nennte', 'other'],
  ['rannte', 'rennte', 'other'],
  ['sandte', 'sendete', 'other'],
  ['wandte', 'wendete', 'other'],
]

/** Strong preterites whose Konjunktiv II has a vowel of its own, or two that are both right. */
const OWN_VOWEL: readonly (readonly [string, readonly string[]])[] = [
  ['starb', ['stürb']],
  ['warf', ['würf']],
  ['warb', ['würb']],
  ['darb', ['dürb']],
  ['half', ['hülf', 'hälf']],
  ['stand', ['stünd', 'ständ']],
  ['gann', ['gänn', 'gönn']],
  ['wann', ['wänn', 'wönn']],
  ['schwamm', ['schwämm', 'schwömm']],
  ['fahl', ['fähl', 'föhl']],
  ['galt', ['gält', 'gölt']],
]

const UMLAUT: Readonly<Record<string, string>> = { a: 'ä', o: 'ö', u: 'ü' }

function strongStems(past: string): readonly string[] {
  const own = OWN_VOWEL.find(([ending]) => past.endsWith(ending))
  if (own !== undefined) return own[1].map((stem) => `${past.slice(0, -own[0].length)}${stem}`)
  return [past.replace(/[aou](?=[^aeiouäöü]*$)/, (vowel) => UMLAUT[vowel] ?? vowel)]
}

/** From the stored preterite. Null for a regular verb, whose Konjunktiv II is its preterite, and for one with no preterite stored. */
export function konjunktivTwo(past: string): KonjunktivTwo | null {
  const mixed = MIXED.find(([ending]) => past.endsWith(ending))
  if (mixed !== undefined) {
    const form = `${past.slice(0, -mixed[0].length)}${mixed[1]}`
    return { kind: mixed[2], forms: ['', 'st', 'n', 't'].map((ending) => `${form}${ending}`) }
  }
  if (past === '' || past.endsWith('e')) return null
  const endingsOf = (stem: string): readonly string[] => ['e', 'est', 'en', 'et', ...(/[tdsßz]$/.test(stem) ? [] : ['st', 't'])]
  return { kind: 'other', forms: strongStems(past).flatMap((stem) => endingsOf(stem).map((ending) => `${stem}${ending}`)) }
}

const declined = (participle: string): readonly string[] => ENDINGS.map((ending) => `${participle}${ending}`)

/** `kommend`, `der kommende Sommer`: on the whole infinitive, the separable prefix included. */
export function presentParticiple(infinitive: string): readonly string[] {
  if (infinitive === 'sein' || MODALS.has(infinitive)) return []
  const participle = `${infinitive.replace(/tun$/, 'tuen')}d`
  return [participle, ...declined(participle)]
}

/** `der veröffentlichte Bericht`. Whether the verb allows it before a noun (`geholfen` does not) is not in the item, so the reader judges it. */
export function pastParticipleDeclined(infinitive: string, participle: string): readonly string[] {
  return infinitive === 'sein' || infinitive === 'haben' || MODALS.has(infinitive) ? [] : declined(participle)
}
