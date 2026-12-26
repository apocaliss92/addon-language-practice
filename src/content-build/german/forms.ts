/**
 * The forms a German item can take in a text, written out: what lets the build say whether a word of a story
 * is one the course has taught. Strict on purpose - no prefixes, no "starts with" - so a word that only looks
 * like a taught one is not taken for it. A form that rests on a grammar point carries the tag of that point.
 */
import type { Adjective, LessonItem, Noun, Verb } from '../../shared/content/item.js'
import { ENDINGS, konjunktivOne, konjunktivTwo, pastParticipleDeclined, presentParticiple, type KonjunktivTwoKind } from './moods.js'

/** The grammar points a form waits for, as tags of the pair's spine. */
export type FormTag = 'perfect-haben' | 'preterite-regular' | 'adjective-endings-definite' | 'comparative-er-als' | 'superlative-am' | 'imperative-du-ihr' | 'dative-plural' | 'infinitive-zu' | 'passive-present'
  | 'konjunktiv-1-forms' | 'konjunktiv-haette' | 'konjunktiv-koennte' | 'konjunktiv-wuerde' | 'konjunktiv-strong-forms' | 'participle-past-adjective' | 'participle-present-adjective'

export interface WordForm {
  /** Nouns as written, everything else lower-case. */
  readonly text: string
  readonly noun: boolean
  readonly tag?: FormTag
  /** The separated prefix that must stand in the same sentence (`stehe ... auf`). */
  readonly prefix?: string
}

const other = (text: string, tag?: FormTag, prefix?: string): WordForm => ({ text: text.toLowerCase(), noun: false, ...(tag === undefined ? {} : { tag }), ...(prefix === undefined ? {} : { prefix }) })
const noun = (text: string, tag?: FormTag): WordForm => ({ text, noun: true, ...(tag === undefined ? {} : { tag }) })

const lastWord = (text: string): string => text.split(' ').at(-1) ?? text

function nounForms(item: Noun): readonly WordForm[] {
  const plural = item.pluralOnly === true ? item.term : (item.plural ?? null)
  const plurals = plural === null ? [] : [noun(plural), ...(/[ns]$/.test(plural) ? [] : [noun(`${plural}n`, 'dative-plural')])]
  if (item.pluralOnly === true) return plurals
  const masculine = item.gender === 'masculine' || item.gender === 'neuter'
  const genitives = item.genitive !== undefined ? [item.genitive] : masculine ? [`${item.term}s`, `${item.term}es`] : []
  return [noun(item.term), ...genitives.map((g) => noun(g)), ...plurals]
}

const PERSONS = ['e', 'st', 't', 'en'] as const

/** The point that teaches each Konjunktiv II. The regular one is the preterite and has no form of its own. */
const KONJUNKTIV_TWO_TAG: Readonly<Record<KonjunktivTwoKind, FormTag>> = { haette: 'konjunktiv-haette', koennte: 'konjunktiv-koennte', wuerde: 'konjunktiv-wuerde', other: 'konjunktiv-strong-forms' }

const pastOf = (item: Verb): string => (item.preterite ?? '').split(' ')[0] ?? ''

/** Konjunktiv I and II of the simple verb. */
function moodForms(simple: string, item: Verb): readonly WordForm[] {
  const two = konjunktivTwo(pastOf(item))
  return [...konjunktivOne(simple).map((f) => other(f, 'konjunktiv-1-forms')), ...(two === null ? [] : two.forms.map((f) => other(f, KONJUNKTIV_TWO_TAG[two.kind])))]
}

/** The finite forms of the simple verb: present, preterite, imperative. */
function finiteForms(simple: string, item: Verb): readonly WordForm[] {
  const stem = simple.replace(/e?n$/, '')
  const linked = /[td]$|[^lrhaeiou][mn]$/.test(stem) ? `${stem}e` : stem
  const sibilant = /(?:s|ß|z|x)$/.test(stem)
  const own = Object.values(item.present ?? {}).map((form) => form.split(' ')[0] ?? form)
  // a stored "ich kann" leaves "könne" to the Konjunktiv, a stored "du nimmst" leaves no "nehmst"
  const ich = item.present?.['ich'] === undefined ? [`${stem}e`] : []
  const second = item.present?.['du'] === undefined ? [`${linked}st`, ...(sibilant ? [`${stem}t`] : [])] : []
  const present = [...ich, ...second, `${linked}t`, simple, ...own]
  const du = (item.present?.['du'] ?? '').split(' ')[0] ?? ''
  const imperative = [stem, ...(/[ieè]/.test(du) && !/[äö]/.test(du) ? [du.replace(/s?t$/, ''), du.replace(/t$/, '')] : [])]
  const past = pastOf(item)
  const strong = past !== '' && !past.endsWith('e')
  const pastLinked = /[tdsß]$/.test(past) ? `${past}e` : past
  const preterite = past === '' ? [] : strong ? [past, `${past}st`, `${pastLinked}st`, `${past}t`, `${pastLinked}t`, `${past}en`] : PERSONS.map((p) => `${past}${p === 'e' ? '' : p.replace(/^e/, '')}`)
  return [...present.map((f) => other(f)), ...imperative.map((f) => other(f, 'imperative-du-ihr')), ...preterite.map((f) => other(f, 'preterite-regular'))]
}

function verbForms(item: Verb): readonly WordForm[] {
  const infinitive = lastWord(item.term)
  const past = item.participle === undefined ? null : lastWord(item.participle)
  const participle = [
    ...(past === null ? [] : [other(past, 'perfect-haben'), ...pastParticipleDeclined(infinitive, past).map((f) => other(f, 'participle-past-adjective'))]),
    ...presentParticiple(infinitive).map((f) => other(f, 'participle-present-adjective')),
  ]
  if (item.separable !== true) return [other(infinitive), ...finiteForms(infinitive, item), ...germanMoodForms(item), ...participle]
  const { prefix, simple } = partsOf(item)
  const apart = finiteForms(simple, item)
  return [
    other(infinitive),
    other(`${prefix}zu${simple}`, 'infinitive-zu'),
    ...participle,
    ...apart.map((f) => other(f.text, f.tag, prefix)),
    ...apart.map((f) => other(`${prefix}${f.text}`, f.tag)),
    ...germanMoodForms(item),
    other(prefix),
  ]
}

const PREFIXES = ['zurück', 'zusammen', 'vorbei', 'weiter', 'kennen', 'statt', 'fern', 'teil', 'weg', 'her', 'hin', 'los', 'mit', 'nach', 'vor', 'aus', 'auf', 'ein', 'ab', 'an', 'bei', 'um', 'zu', 'da'] as const
const prefixOf = (infinitive: string): string => PREFIXES.find((p) => infinitive.startsWith(p)) ?? ''

/** A separable verb as its prefix and the verb without it. */
function partsOf(item: Verb): { readonly prefix: string; readonly simple: string } {
  const infinitive = lastWord(item.term)
  const prefix = item.preterite?.split(' ').at(-1) ?? prefixOf(infinitive)
  return { prefix, simple: infinitive.slice(prefix.length) }
}

/** Konjunktiv I and II of a verb as a sentence shows them: apart from the prefix, or in one word at the end of the clause. */
export function germanMoodForms(item: Verb): readonly WordForm[] {
  if (item.separable !== true) return moodForms(lastWord(item.term), item)
  const { prefix, simple } = partsOf(item)
  return moodForms(simple, item).flatMap((f) => [other(f.text, f.tag, prefix), other(`${prefix}${f.text}`, f.tag)])
}

/** `teuer` is `teure`, `dunkel` is `dunkle`, `hoch` is `hohe`. */
function adjectiveStem(term: string): readonly string[] {
  if (term === 'hoch') return ['hoh']
  if (/(?:euer|auer|el)$/.test(term)) return [term, term.replace(/e([rl])$/, '$1')]
  return term.endsWith('e') ? [term.slice(0, -1)] : [term]
}

function adjectiveForms(item: Adjective): readonly WordForm[] {
  const declined = (stem: string, tag: FormTag): readonly WordForm[] => ENDINGS.map((e) => other(`${stem}${e}`, tag))
  const superlative = item.superlative === undefined ? null : lastWord(item.superlative)
  return [
    other(item.term),
    ...adjectiveStem(item.term).flatMap((stem) => declined(stem, 'adjective-endings-definite')),
    ...(item.comparative === undefined ? [] : [other(item.comparative, 'comparative-er-als'), ...declined(item.comparative, 'comparative-er-als')]),
    ...(superlative === null ? [] : [other(superlative, 'superlative-am'), ...declined(superlative.replace(/en$/, ''), 'superlative-am')]),
  ]
}

/** Every form of an item. A phrase is only the words it is written with: the examples of the course show the rest. */
export function germanForms(item: LessonItem): readonly WordForm[] {
  if (item.kind === 'phrase') return []
  switch (item.pos) {
    case 'noun':
      return nounForms(item)
    case 'verb':
      return verbForms(item)
    case 'adjective':
      return adjectiveForms(item)
    default:
      return item.term.split(' ').map((word) => (/^\p{Lu}/u.test(word) ? noun(word) : other(word)))
  }
}

const POSSESSIVES = ['mein', 'dein', 'sein', 'ihr', 'Ihr', 'unser', 'eur'] as const
const possessivesWith = (...endings: readonly string[]): readonly string[] => POSSESSIVES.flatMap((p) => endings.map((e) => `${p}${e}`))

/**
 * The words a grammar point teaches as a table and no item lists: the endings of the possessives. Every
 * possessive comes before both points, so the point that brings the ending is the one that decides.
 */
export const GERMAN_POINT_WORDS: ReadonlyMap<string, readonly string[]> = new Map([
  ['accusative-masculine', possessivesWith('en')],
  ['dative-prepositions', possessivesWith('em', 'er')],
])
