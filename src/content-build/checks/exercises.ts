/**
 * Exercises: the answer keys against the real answer checker, the items an exercise names, and the
 * balance of a unit. Accepted answers must pass the checker; a distractor must be refused by it.
 */
import { judgeText, normalizeAnswer, type TextRules } from '../../shared/answer-check.js'
import type { ActivityId, Language } from '../../shared/content/common.js'
import { BLANK, typedAnswers, type Exercise } from '../../shared/content/exercise.js'
import { isNoun, type Item } from '../../shared/content/item.js'
import { profileOf } from '../../shared/languages/index.js'
import { error, type Finding } from '../findings.js'
import { exercisesOf, itemsOf, type ExerciseRef, type PairModel } from '../model.js'
import { NEAR_DUPLICATE, similarPairs } from './similarity.js'

const accepted = (verdict: string): boolean => verdict === 'right' || verdict === 'right-note'

/** The activity an exercise type may carry, so switching an activity off removes exactly its exercises. */
const ACTIVITIES_OF: Readonly<Record<Exercise['type'], readonly ActivityId[]>> = {
  choice: ['cards', 'writing', 'reading'],
  fill: ['cards', 'writing'],
  translate: ['cards', 'writing'],
  reorder: ['writing'],
  listening: ['listening'],
  pronunciation: ['speaking'],
  match: ['cards'],
  gender: ['cards'],
  dictation: ['listening'],
  'idiom-meaning': ['idioms'],
  'idiom-complete': ['idioms'],
  reading: ['reading'],
}

function rulesOf(exercise: Exercise, language: Language): TextRules {
  return {
    language,
    ...(exercise.strictAccents === undefined ? {} : { strictAccents: exercise.strictAccents }),
    ...(exercise.distinct === undefined ? {} : { distinct: exercise.distinct }),
    ...(exercise.others === undefined ? {} : { others: exercise.others }),
  }
}

/** Whole-word containment of `needle` in `haystack`, accents and case ignored. */
const contains = (haystack: string, needle: string): boolean => {
  const n = normalizeAnswer(needle)
  return n !== '' && ` ${normalizeAnswer(haystack)} `.includes(` ${n} `)
}

function checkChoiceLike(ref: ExerciseRef, prompt: string, options: readonly string[], answer: number, language: Language): Finding[] {
  const { exercise, file } = ref
  const right = options[answer] ?? ''
  const findings: Finding[] = []
  options.forEach((option, i) => {
    if (i !== answer && accepted(judgeText(option, [right], rulesOf(exercise, language)).verdict)) {
      findings.push(error('distractor-accepted', file, `option "${option}" is accepted as the answer "${right}"`, [exercise.id]))
    }
  })
  if (contains(prompt, right)) findings.push(error('answer-in-prompt', file, `the answer "${right}" is written in the prompt`, [exercise.id]))
  return findings
}

function checkTyped(ref: ExerciseRef, answers: readonly string[], language: Language): Finding[] {
  const { exercise, file } = ref
  const rules = rulesOf(exercise, language)
  const findings: Finding[] = []
  for (const answer of answers) {
    if (judgeText(answer, answers, rules).verdict !== 'right') findings.push(error('answer-refused', file, `the listed answer "${answer}" does not pass the checker`, [exercise.id]))
  }
  for (const form of [...(exercise.others ?? []), ...(exercise.distinct ?? [])]) {
    if (accepted(judgeText(form, answers, rules).verdict)) findings.push(error('distractor-accepted', file, `"${form}" is listed as wrong but the checker accepts it`, [exercise.id]))
  }
  return findings
}

/** A trailing "(comprare)" or "(on the right)" tells the learner what to put in; it is not part of the sentence. */
function withoutHint(prompt: string): string {
  return prompt.replace(/\s*\([^()]*\)\s*$/, '')
}

function checkFull(ref: ExerciseRef, prompt: string, answers: readonly string[], full: string, language: Language): Finding[] {
  const { exercise, file } = ref
  const fold = profileOf(language).fold
  const first = answers[0] ?? ''
  const findings: Finding[] = []
  if (exercise.type === 'fill' || exercise.type === 'idiom-complete') {
    if (fold(withoutHint(prompt).replace(BLANK, first)) !== fold(full)) findings.push(error('full-mismatch', file, `"${first}" put into the blank does not give "${full}"`, [exercise.id]))
  } else if (!answers.some((a) => fold(a) === fold(full))) {
    findings.push(error('full-mismatch', file, `"${full}" is not one of the accepted answers`, [exercise.id]))
  }
  for (const answer of answers) {
    if (contains(prompt.replace(BLANK, ' '), answer)) findings.push(error('answer-in-prompt', file, `the answer "${answer}" is written in the prompt`, [exercise.id]))
  }
  return findings
}

function checkReorder(ref: ExerciseRef, exercise: Extract<Exercise, { type: 'reorder' }>): Finding[] {
  const orders = [exercise.answer.join(' '), ...(exercise.orders ?? [])].map(normalizeAnswer)
  return new Set(orders).size === orders.length ? [] : [error('reorder-order', ref.file, 'a listed order repeats another', [exercise.id])]
}

/** The index of the right option of an exercise that has one, for the position spread. */
function answerIndexOf(exercise: Exercise): number | null {
  return exercise.type === 'choice' || exercise.type === 'listening' || exercise.type === 'idiom-meaning' ? exercise.answer : null
}

function checkOne(ref: ExerciseRef, model: PairModel, items: ReadonlyMap<string, { readonly item: Item; readonly order: number }>): Finding[] {
  const { exercise, file } = ref
  const findings: Finding[] = []
  const to = model.to
  const known = model.from

  for (const id of exercise.items) {
    const found = items.get(id)
    if (found === undefined) findings.push(error('exercise-item', file, `exercise ${exercise.id} tests ${id}, which does not exist`, [exercise.id, id]))
    else if (ref.order !== null && found.order > ref.order) findings.push(error('exercise-item-late', file, `exercise ${exercise.id} tests ${id}, which a later lesson introduces`, [exercise.id, id]))
  }
  if (ref.order !== null && exercise.items.length === 0) findings.push(error('exercise-no-items', file, `exercise ${exercise.id} names no item it tests`, [exercise.id]))
  if (!ACTIVITIES_OF[exercise.type].includes(exercise.activity)) findings.push(error('activity-type', file, `a ${exercise.type} exercise cannot be the ${exercise.activity} activity`, [exercise.id]))

  const answers = typedAnswers(exercise)
  if (answers !== null) findings.push(...checkTyped(ref, answers, to))
  switch (exercise.type) {
    case 'choice':
      findings.push(...checkChoiceLike(ref, exercise.prompt, exercise.options, exercise.answer, to))
      break
    case 'listening':
      findings.push(...checkChoiceLike(ref, '', exercise.options, exercise.answer, known))
      break
    case 'idiom-meaning': {
      findings.push(...checkChoiceLike(ref, exercise.idiom, exercise.options, exercise.answer, known))
      const idiom = exercise.items.map((id) => items.get(id)?.item).find((i) => i?.kind === 'idiom')
      const right = exercise.options[exercise.answer] ?? ''
      if (idiom === undefined) findings.push(error('idiom-meaning-item', file, `exercise ${exercise.id} names no idiom`, [exercise.id]))
      else if (profileOf(known).fold(right) !== profileOf(known).fold(idiom.meaning)) findings.push(error('idiom-meaning-item', file, `the right option "${right}" is not the meaning of ${idiom.id}`, [exercise.id, idiom.id]))
      break
    }
    case 'fill':
    case 'idiom-complete':
    case 'translate':
      findings.push(...checkFull(ref, exercise.prompt, exercise.answers, exercise.full, to))
      break
    case 'reorder':
      findings.push(...checkReorder(ref, exercise))
      break
    case 'gender': {
      const profile = profileOf(to)
      const noun = exercise.items.map((id) => items.get(id)?.item).find((i) => i !== undefined && isNoun(i) && normalizeAnswer(i.term) === normalizeAnswer(exercise.noun))
      if (profile.genders.length === 0) findings.push(error('gender-exercise', file, `${to} has no genders to ask for`, [exercise.id]))
      else if (!profile.genders.some((g) => g.gender === exercise.answer)) findings.push(error('gender-exercise', file, `${exercise.answer} is not a gender of ${to}`, [exercise.id]))
      if (noun === undefined) findings.push(error('gender-exercise', file, `the noun "${exercise.noun}" is not among the items of ${exercise.id}`, [exercise.id]))
      else if (isNoun(noun) && noun.gender !== exercise.answer) findings.push(error('gender-exercise', file, `${noun.id} is ${noun.gender ?? 'unmarked'}, not ${exercise.answer}`, [exercise.id, noun.id]))
      break
    }
    default:
      break
  }
  return findings
}

/** A unit whose right option sits in one place most of the time teaches the learner the position, not the word. */
export const POSITION_MIN_CHOICES = 8
export const POSITION_MAX_SHARE = 0.5

function checkPositions(refs: readonly ExerciseRef[]): Finding[] {
  const byHome = new Map<string, number[]>()
  for (const { exercise, home } of refs) {
    const index = answerIndexOf(exercise)
    if (index !== null) byHome.set(home, [...(byHome.get(home) ?? []), index])
  }
  const findings: Finding[] = []
  for (const [home, indexes] of byHome) {
    if (indexes.length < POSITION_MIN_CHOICES) continue
    const counts = new Map<number, number>()
    for (const i of indexes) counts.set(i, (counts.get(i) ?? 0) + 1)
    const [position, count] = [...counts.entries()].toSorted((a, b) => b[1] - a[1])[0] ?? [0, 0]
    if (count / indexes.length > POSITION_MAX_SHARE) findings.push(error('answer-position', home, `${count} of ${indexes.length} right options sit at position ${position + 1}`, [home]))
  }
  return findings
}

const promptOf = (e: Exercise): string | null =>
  e.type === 'choice' || e.type === 'fill' || e.type === 'translate' || e.type === 'reorder' || e.type === 'idiom-complete' ? e.prompt : e.type === 'dictation' || e.type === 'listening' ? e.spoken : null

export function checkExercises(model: PairModel): Finding[] {
  const items = new Map(itemsOf(model).map((r) => [r.item.id, { item: r.item, order: r.order }]))
  const refs = exercisesOf(model)
  const findings = refs.flatMap((ref) => checkOne(ref, model, items))
  findings.push(...checkPositions(refs))

  const seen = new Map<string, string>()
  const texts: { id: string; text: string }[] = []
  for (const ref of refs) {
    const prompt = promptOf(ref.exercise)
    if (prompt === null) continue
    const key = `${ref.exercise.type}|${normalizeAnswer(prompt)}`
    const first = seen.get(key)
    if (first === undefined) seen.set(key, ref.exercise.id)
    else findings.push(error('duplicate-exercise', ref.file, `${ref.exercise.id} asks what ${first} already asks`, [first, ref.exercise.id]))
    texts.push({ id: ref.exercise.id, text: prompt })
  }
  return findings.concat(similarPairs(texts, NEAR_DUPLICATE).map(({ a, b, score }) => ({ severity: 'warning' as const, code: 'near-duplicate', file: model.pair, message: `prompts are ${Math.round(score * 100)}% alike`, ids: [a.id, b.id] })))
}
