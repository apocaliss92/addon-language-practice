/**
 * Form cards: one gap on a form a word of the course stores (an irregular person of the present, the perfect with its
 * auxiliary, the preterite, the plural, the comparative). A pure function, like the sentence cards.
 *
 * Nothing is guessed: a form that is not written in the content is not asked, and neither is one in doubt (two words
 * written the same with different forms, or a second form that is as right: `doubtful.ts`).
 */
import type { Language, Level, LevelContent } from '../content-schema.js'
import { BLANK } from '../content/exercise.js'
import type { Adjective, LessonItem, Noun, Verb } from '../content/item.js'
import { profileOf, shownTerm } from '../languages/index.js'
import { meaningOf } from '../sentences/meaning.js'
import { EITHER_AUXILIARY, RARE_COMPARATIVES, RARE_PLURALS, TWO_RIGHT_FORMS, TWO_RIGHT_SUPERLATIVES } from './doubtful.js'
import { formTexts, type FormTexts } from './texts.js'

export const FORM_KINDS = ['present', 'perfect', 'preterite', 'plural', 'comparative'] as const
export type FormKind = (typeof FORM_KINDS)[number]

export interface FormCard {
  /** Stable: the item and the form, whatever their place in the course. */
  readonly id: string
  readonly kind: FormKind
  readonly itemId: string
  readonly lessonId: string
  readonly level: Level
  /** The text with one `___`. */
  readonly prompt: string
  readonly answer: string
  /** The text written whole, and what the phone reads when that is not a text to read. */
  readonly full: string
  readonly speech?: string
  /** What is asked, in the known language. */
  readonly hint: string
  readonly explanation: string
  /** The other stored forms of the word: right words, wrong here. */
  readonly others: readonly string[]
}

/** A card before it knows where its word is. */
type Asked = Pick<FormCard, 'kind' | 'prompt' | 'answer' | 'full' | 'speech' | 'hint' | 'explanation'> & { readonly key: string }

const ID = /^form-.+-(present-[a-z]+|perfect|preterite|plural|comparative)$/

/** Which form an exercise asks, or null when it is not a form card. */
export function formKindOf(exerciseId: string): FormKind | null {
  const key = ID.exec(exerciseId)?.[1]
  return FORM_KINDS.find((kind) => key === kind || key?.startsWith(`${kind}-`) === true) ?? null
}

/** The third person as it is stored (one form for the three pronouns), and the pronoun that is right with every verb when it is read aloud (`es regnet`). */
const THIRD = 'er/sie/es'
const READ_THIRD = 'es'

interface VerbParts {
  readonly verb: Verb
  readonly lemma: string
  readonly meaning: string
  readonly texts: FormTexts
}

/** A conjugated form with its pronoun: the gap is the verb alone, and the separable part stays written after it. */
function conjugated(verb: Verb, person: string, stored: string): { readonly prompt: string; readonly answer: string; readonly full: string; readonly speech?: string } {
  const [form = '', ...rest] = stored.split(' ')
  const after = [...(verb.reflexive === true ? ['sich'] : []), ...rest]
  const said = (pronoun: string, middle: string): string => [pronoun, middle, ...after].join(' ')
  const pronoun = person === 'er' ? THIRD : person
  return { prompt: said(pronoun, BLANK), answer: form, full: said(pronoun, form), ...(person === 'er' ? { speech: said(READ_THIRD, form) } : {}) }
}

function presentOf({ verb, lemma, meaning, texts }: VerbParts, persons: readonly string[]): readonly Asked[] {
  // Only the third person has a reflexive pronoun that is always `sich`: the others are not stored (mich or mir).
  const asked = persons.flatMap((person) => {
    const form = verb.present?.[person]
    return form === undefined || form === verb.term || (verb.reflexive === true && person !== 'er') ? [] : [{ person, form }]
  })
  const forms = asked.map(({ person, form }) => conjugated(verb, person, form).full).join(', ')
  return asked.map(({ person, form }) => ({ kind: 'present', key: `present-${person}`, ...conjugated(verb, person, form), hint: texts.present(lemma, meaning, person === 'sie'), explanation: texts.whyPresent(lemma, forms) }))
}

/** `hat sich beworben`, `ist gekommen`; null when the content does not store both parts. */
function perfectForm(verb: Verb): string | null {
  if (verb.auxiliary === undefined || verb.participle === undefined) return null
  return [verb.auxiliary, ...(verb.reflexive === true ? ['sich'] : []), verb.participle].join(' ')
}

function perfectOf({ verb, lemma, meaning, texts }: VerbParts): readonly Asked[] {
  const form = perfectForm(verb)
  if (form === null || verb.participle === undefined) return []
  // A reflexive verb always has `hat`, and its pronoun stands between the two parts.
  const choose = verb.reflexive !== true && !EITHER_AUXILIARY.has(verb.term)
  const answer = choose ? form : verb.participle
  const before = choose ? THIRD : `${THIRD} ${form.slice(0, -verb.participle.length).trim()}`
  const auxiliary = verb.auxiliary === 'ist' ? 'sein' : 'haben'
  return [{ kind: 'perfect', key: 'perfect', prompt: `${before} ${BLANK}`, answer, full: `${THIRD} ${form}`, speech: `${READ_THIRD} ${form}`, hint: texts.perfect(lemma, meaning, choose), explanation: texts.whyPerfect(lemma, auxiliary, form) }]
}

function preteriteOf({ verb, lemma, meaning, texts }: VerbParts): readonly Asked[] {
  if (verb.preterite === undefined) return []
  const perfect = TWO_RIGHT_FORMS.perfect.has(verb.term) ? null : perfectForm(verb)
  const card = conjugated(verb, 'er', verb.preterite)
  return [{ kind: 'preterite', key: 'preterite', ...card, hint: texts.preterite(lemma, meaning), explanation: texts.whyPreterite(lemma, card.full.slice(THIRD.length + 1), perfect) }]
}

function pluralOf(noun: Noun, lemma: string, article: string, texts: FormTexts): readonly Asked[] {
  if (typeof noun.plural !== 'string' || noun.gender === undefined || RARE_PLURALS.has(noun.term)) return []
  const full = `${lemma}, ${article} ${noun.plural}`
  return [{ kind: 'plural', key: 'plural', prompt: `${lemma}, ${article} ${BLANK}`, answer: noun.plural, full, speech: `${article} ${noun.plural}`, hint: texts.plural(meaningOf(noun, lemma)), explanation: texts.whyPlural }]
}

function comparativeOf(adjective: Adjective, texts: FormTexts): readonly Asked[] {
  const { term, comparative, superlative } = adjective
  if (comparative === undefined || RARE_COMPARATIVES.has(term)) return []
  const shown = superlative === undefined || TWO_RIGHT_SUPERLATIVES.has(term) ? null : superlative
  return [{ kind: 'comparative', key: 'comparative', prompt: `${term}, ${BLANK}`, answer: comparative, full: `${term}, ${comparative}`, hint: texts.comparative(meaningOf(adjective, term)), explanation: texts.whyComparative(term, shown) }]
}

/** Everything that could be asked of one word. */
function askedOf(item: LessonItem, known: Language, learned: Language): readonly Asked[] {
  if (item.kind !== 'word') return []
  const profile = profileOf(learned)
  const texts = formTexts(known)
  const lemma = shownTerm(profile, item)
  switch (item.pos) {
    case 'verb': {
      const parts: VerbParts = { verb: item, lemma, meaning: meaningOf(item, lemma), texts }
      return [...presentOf(parts, profile.persons), ...perfectOf(parts), ...preteriteOf(parts)]
    }
    case 'noun':
      return profile.pluralArticle === null ? [] : pluralOf(item, lemma, profile.pluralArticle, texts)
    case 'adjective':
      return comparativeOf(item, texts)
    default:
      return []
  }
}

/** The forms an item stores, to tell a wrong form from a typo. */
function storedForms(item: LessonItem): readonly string[] {
  if (item.kind !== 'word') return []
  switch (item.pos) {
    case 'verb':
      return [item.term, ...Object.values(item.present ?? {}), item.participle ?? '', item.preterite ?? ''].flatMap((form) => form.split(' '))
    case 'noun':
      return [item.term]
    case 'adjective':
      return [item.term, item.superlative?.split(' ').at(-1) ?? '']
    default:
      return []
  }
}

/** The meaning of some words writes the very form that would be asked (`si usa soprattutto al plurale: Nudeln`). */
const isGivenAway = (item: LessonItem, asked: Asked): boolean => item.meaning.split(/[^\p{L}]+/u).includes(asked.answer.split(' ').at(-1) ?? '')

/** Whether form cards are made for this learned language: elsewhere nothing about them is offered. */
export const makesForms = (learned: string | null): boolean => learned === 'de'

/** Every form card of the levels of ONE pair, in the order of the course. */
export function formCards(modules: readonly LevelContent[]): readonly FormCard[] {
  const [first] = modules
  if (first === undefined || !makesForms(first.to)) return []
  const all = modules.flatMap((m) => m.units.flatMap((u) => u.lessons.flatMap((lesson) => lesson.items.flatMap((item) => askedOf(item, first.from, first.to).map((asked) => ({ item, asked, lessonId: lesson.id, level: m.level }))))))
  // The answers each question has across the words written the same (`hängen`: hing, hängte).
  const answers = new Map<string, Set<string>>()
  const question = (item: LessonItem, asked: Asked): string => `${item.term}|${asked.key}`
  for (const { item, asked } of all) answers.set(question(item, asked), (answers.get(question(item, asked)) ?? new Set()).add(asked.full))
  return all.flatMap(({ item, asked, lessonId, level }): FormCard[] => {
    if (isGivenAway(item, asked) || TWO_RIGHT_FORMS[asked.kind].has(item.term) || answers.get(question(item, asked))?.size !== 1) return []
    const { key, ...card } = asked
    return [{ ...card, id: `form-${item.id}-${key}`, itemId: item.id, lessonId, level, others: [...new Set(storedForms(item))].filter((form) => form !== '' && form !== card.answer) }]
  })
}
