/** Items against the profile of the learned language, their level, and each other. */
import { levelIndex, type Level } from '../../shared/content/common.js'
import { isNoun, isVerb, type Item } from '../../shared/content/item.js'
import { normalizeAnswer } from '../../shared/answer-check.js'
import { VERB_FIELDS, profileOf, type LanguageProfile } from '../../shared/languages/index.js'
import { error, warning, type Finding } from '../findings.js'
import { itemsOf, lessonsOf, type PairModel } from '../model.js'
import { NEAR_DUPLICATE, similarPairs } from './similarity.js'

/** The profile's requirements for one item, whatever file it sits in. */
export function checkItem(item: Item, file: string, profile: LanguageProfile): Finding[] {
  const findings: Finding[] = []
  if (isNoun(item)) {
    const has = profile.genders.length > 0
    if (has && item.gender === undefined) findings.push(error('noun-gender', file, `noun ${item.id} needs a gender (${profile.genders.map((g) => g.gender).join(', ')})`, [item.id]))
    if (has && item.gender !== undefined && !profile.genders.some((g) => g.gender === item.gender)) {
      findings.push(error('noun-gender', file, `noun ${item.id} is ${item.gender}, which ${profile.language} does not have`, [item.id]))
    }
    if (!has && item.gender !== undefined) findings.push(error('noun-gender', file, `noun ${item.id} has a gender, ${profile.language} has none`, [item.id]))
    if (profile.nounsNeedPlural && item.plural === undefined) findings.push(error('noun-plural', file, `noun ${item.id} needs a plural, or an explicit null`, [item.id]))
  }
  if (isVerb(item)) {
    for (const field of VERB_FIELDS) {
      const from = profile.verbRequiredFrom[field]
      if (from !== null && levelIndex(item.level) >= levelIndex(from) && item[field] === undefined) {
        findings.push(error('verb-field', file, `verb ${item.id} needs ${field} from ${from}`, [item.id]))
      }
    }
    if (item.separable === true && item.examples.length > 0 && item.examples.every((e) => normalizeAnswer(e.text).split(' ').includes(normalizeAnswer(item.term)))) {
      findings.push(warning('separable-example', file, `no example of the separable verb ${item.id} shows it separated`, [item.id]))
    }
  }
  return findings
}

const words = (text: string): number => text.split(/\s+/).filter((w) => w !== '').length

function sentenceLengths(item: Item, level: Level, file: string, profile: LanguageProfile): Finding[] {
  const cap = profile.maxWords[level]
  return item.examples
    .filter((e) => words(e.text) > cap)
    .map((e) => error('sentence-length', file, `an example of ${item.id} has ${words(e.text)} words, ${level} allows ${cap}`, [item.id]))
}

export function checkItems(model: PairModel): Finding[] {
  const profile = profileOf(model.to)
  const findings: Finding[] = []
  for (const ref of lessonsOf(model)) {
    for (const item of ref.lesson.items) {
      findings.push(...checkItem(item, ref.file, profile), ...sentenceLengths(item, ref.level, ref.file, profile))
      if (levelIndex(item.level) > levelIndex(ref.level)) findings.push(error('item-level', ref.file, `item ${item.id} is ${item.level}, above the ${ref.level} lesson ${ref.lesson.id}`, [item.id]))
    }
    for (const example of ref.lesson.intro.examples) {
      if (words(example.text) > profile.maxWords[ref.level]) findings.push(error('sentence-length', ref.file, `an intro example of ${ref.lesson.id} is too long for ${ref.level}`, [ref.lesson.id]))
    }
  }
  for (const level of model.levels) {
    if (level.deck === null) continue
    for (const idiom of level.deck.deck.idioms) {
      findings.push(...checkItem(idiom, level.deck.file, profile), ...sentenceLengths(idiom, level.level, level.deck.file, profile))
      if (levelIndex(idiom.level) > levelIndex(level.level)) findings.push(error('item-level', level.deck.file, `idiom ${idiom.id} is ${idiom.level}, above its ${level.level} deck`, [idiom.id]))
    }
  }

  // Two records of one word with the same meaning are one word written twice.
  const seen = new Map<string, string>()
  for (const { item, file } of itemsOf(model)) {
    const key = `${item.kind}|${normalizeAnswer(item.term)}|${normalizeAnswer(item.meaning)}`
    const first = seen.get(key)
    if (first === undefined) seen.set(key, item.id)
    else findings.push(error('duplicate-item', file, `${item.id} repeats ${first}: same term and meaning`, [first, item.id]))
  }
  const sentences = itemsOf(model).flatMap(({ item }) => item.examples.map((e, i) => ({ id: `${item.id}#${i + 1}`, text: e.text })))
  for (const { a, b, score } of similarPairs(sentences, NEAR_DUPLICATE)) {
    findings.push(warning('near-duplicate', model.pair, `example sentences are ${Math.round(score * 100)}% alike`, [a.id, b.id]))
  }
  return findings
}
