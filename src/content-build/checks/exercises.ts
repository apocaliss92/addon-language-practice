/**
 * Exercises: the answer keys against the real answer checker, the items an exercise names, and the
 * balance of a unit. Accepted answers must pass the checker; a distractor must be refused by it.
 */
import { judgeText, normalizeAnswer } from '../../shared/answer-check.js'
import { rulesOf } from '../../shared/answer-rules.js'
import type { ActivityId, Language } from '../../shared/content/common.js'
import { BLANK, typedAnswers, type Exercise } from '../../shared/content/exercise.js'
import { gendersOf, isNoun, type Item } from '../../shared/content/item.js'
import { lessonShapeProblems } from '../../shared/content/lesson.js'
import { profileOf } from '../../shared/languages/index.js'
import { error, warning, type Finding } from '../findings.js'
import { exercisesOf, itemsOf, lessonsOf, type ExerciseRef, type PairModel } from '../model.js'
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

/** The words of a text as written: case folded, accents KEPT (è is not e), punctuation dropped. */
const wordsOf = (text: string): readonly string[] => text.normalize('NFC').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []

/** Whether `needle` occurs in `haystack` as a run of whole words, the same forms and the same accents. */
function shownIn(haystack: string, needle: string): boolean {
  const n = wordsOf(needle)
  if (n.length === 0) return false
  // every blank splits the prompt, so words on either side of it are never read as neighbours
  return haystack.split(BLANK).some((part) => ` ${wordsOf(part).join(' ')} `.includes(` ${n.join(' ')} `))
}

/**
 * The answer written in its own prompt. Only a whole answer SENTENCE (two words or more) shown in the prompt
 * gives the exercise away, so that is an error; one word that happens to occur elsewhere in the prompt
 * ("... und du hast auch ___ Hund" for `einen`) is a warning. Forms are compared exactly: `e` is not `è`.
 */
function answerInPrompt(ref: ExerciseRef, prompt: string, texts: readonly string[]): Finding[] {
  const { exercise, file } = ref
  const findings: Finding[] = []
  for (const text of new Set(texts)) {
    if (!shownIn(prompt, text)) continue
    const sentence = wordsOf(text).length >= 2
    const make = sentence ? error : warning
    findings.push(make('answer-in-prompt', file, `the answer "${text}" is written in the prompt${sentence ? '' : ' (one word; check that the prompt does not give it away)'}`, [exercise.id]))
  }
  return findings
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
  findings.push(...answerInPrompt(ref, prompt, [right]))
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
  findings.push(...answerInPrompt(ref, withoutHint(prompt), [...answers, full]))
  return findings
}

/** Orders are compared as tile sequences, the way the player compares them: tile by tile, case and accents ignored. */
function checkReorder(ref: ExerciseRef, exercise: Extract<Exercise, { type: 'reorder' }>): Finding[] {
  const orders = [exercise.answer, ...(exercise.orders ?? [])].map((tiles) => JSON.stringify(tiles.map(normalizeAnswer)))
  return new Set(orders).size === orders.length ? [] : [error('reorder-order', ref.file, 'a listed order repeats another', [exercise.id])]
}

/** What is spoken is one of the answers: a dictation whose audio the learner could not write is broken. */
function checkDictation(ref: ExerciseRef, exercise: Extract<Exercise, { type: 'dictation' }>, language: Language): Finding[] {
  const verdict = judgeText(exercise.spoken, exercise.answers, rulesOf(exercise, language)).verdict
  return verdict === 'right' ? [] : [error('dictation-spoken', ref.file, `what is spoken ("${exercise.spoken}") is not among the accepted answers`, [exercise.id])]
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
    if (found === undefined) {
      // a unit that failed its schema takes its items with it: that error is already reported once
      if (!model.incomplete) findings.push(error('exercise-item', file, `exercise ${exercise.id} tests ${id}, which does not exist`, [exercise.id, id]))
    }
    else if (ref.order !== null && found.order > ref.order) findings.push(error('exercise-item-late', file, `exercise ${exercise.id} tests ${id}, which a later lesson introduces`, [exercise.id, id]))
  }
  if (ref.order !== null && exercise.items.length === 0) findings.push(error('exercise-no-items', file, `exercise ${exercise.id} names no item it tests`, [exercise.id]))
  if (!ACTIVITIES_OF[exercise.type].includes(exercise.activity)) findings.push(error('activity-type', file, `a ${exercise.type} exercise cannot be the ${exercise.activity} activity`, [exercise.id]))

  if (exercise.strictAccents === true && profileOf(to).transliterates) {
    findings.push(warning('strict-accents-no-effect', file, `strictAccents has no effect in ${to}: it writes ä ö ü ß as ae oe ue ss, so an accent can never be the point`, [exercise.id]))
  }
  const answers = typedAnswers(exercise)
  if (answers !== null) findings.push(...checkTyped(ref, answers, to))
  switch (exercise.type) {
    case 'choice':
      findings.push(...checkChoiceLike(ref, exercise.prompt, exercise.options, exercise.answer, to))
      // Without it the app cannot tell whether the right option may be read aloud; `neither` is the explicit "no language".
      if (exercise.optionsIn === undefined) findings.push(error('choice-options-language', file, `choice ${exercise.id} does not say which language its options are in: set optionsIn to learned, known or neither (digits, a formula)`, [exercise.id]))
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
    case 'dictation':
      findings.push(...checkDictation(ref, exercise, to))
      break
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
      else if (isNoun(noun)) {
        const given = [exercise.answer, exercise.alsoAnswer].filter((g) => g !== undefined).toSorted()
        const right = gendersOf(noun).toSorted()
        if (noun.pluralOnly === true) findings.push(error('gender-exercise', file, `${noun.id} exists only in the plural: it has no gender to ask for`, [exercise.id, noun.id]))
        else if (right.length === 0 || given.join() !== right.join()) {
          findings.push(error('gender-exercise', file, `${noun.id} is ${right.join(' and ') || 'unmarked'}; the exercise accepts ${given.join(' and ')} (every accepted gender of the noun, and only those)`, [exercise.id, noun.id]))
        }
      }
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
  for (const ref of lessonsOf(model)) {
    for (const problem of lessonShapeProblems(ref.lesson)) findings.push(error('lesson-shape', ref.file, `lesson ${ref.lesson.id}: ${problem}`, [ref.lesson.id]))
  }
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
