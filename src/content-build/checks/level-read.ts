/**
 * What only a read of the whole level can see: where the right option sits in each lesson, whether it is the
 * longest, and whether an example sentence is taught in two lessons. No check here looks at one exercise alone.
 */
import { normalizeAnswer } from '../../shared/answer-check.js'
import type { Lesson } from '../../shared/content/lesson.js'
import { error, warning, type Finding } from '../findings.js'
import { lessonsOf, type PairModel } from '../model.js'

/** A lesson with at least this many multiple-choice questions is judged on the spread of its right options. */
export const LESSON_POSITION_MIN = 4
/** More than this share of a lesson's right options at one position teaches the position, not the word. */
export const LESSON_POSITION_MAX_SHARE = 0.5
/** More than this share of a lesson's right options being the longest one teaches the length, not the word. */
export const LESSON_LONGEST_MAX_SHARE = 0.5

interface Choice {
  readonly options: readonly string[]
  readonly answer: number
}

/** Every multiple-choice question of a lesson: choice, listening, idiom-meaning and the questions of a reading. */
export function choicesOf(lesson: Lesson): readonly Choice[] {
  return lesson.exercises.flatMap((e): readonly Choice[] => {
    if (e.type === 'choice' || e.type === 'listening' || e.type === 'idiom-meaning') return [{ options: e.options, answer: e.answer }]
    if (e.type === 'reading') return e.questions.map((q) => ({ options: q.options, answer: q.answer }))
    return []
  })
}

const isStrictlyLongest = ({ options, answer }: Choice): boolean => {
  const lengths = options.map((o) => o.length)
  const right = lengths[answer] ?? 0
  return right === Math.max(...lengths) && lengths.filter((n) => n === right).length === 1
}

function checkLessonChoices(model: PairModel): Finding[] {
  const findings: Finding[] = []
  for (const { lesson, file } of lessonsOf(model)) {
    const choices = choicesOf(lesson)
    if (choices.length < 3) continue
    const counts = new Map<number, number>()
    for (const c of choices) counts.set(c.answer, (counts.get(c.answer) ?? 0) + 1)
    const [position, count] = [...counts.entries()].toSorted((a, b) => b[1] - a[1])[0] ?? [0, 0]
    const skewed = choices.length >= LESSON_POSITION_MIN ? count / choices.length > LESSON_POSITION_MAX_SHARE : counts.size === 1
    if (skewed) findings.push(error('answer-position-lesson', file, `lesson ${lesson.id}: ${count} of ${choices.length} right options sit at position ${position + 1}`, [lesson.id]))
    if (choices.length >= LESSON_POSITION_MIN) {
      const longest = choices.filter(isStrictlyLongest).length
      if (longest / choices.length > LESSON_LONGEST_MAX_SHARE) findings.push(warning('answer-longest', file, `lesson ${lesson.id}: the right option is the longest in ${longest} of ${choices.length} questions`, [lesson.id]))
    }
  }
  return findings
}

/** An example sentence of two words or more taught by items of two different lessons is one sentence taught twice. */
function checkRepeatedExamples(model: PairModel): Finding[] {
  const first = new Map<string, { readonly lesson: string; readonly item: string }>()
  const findings: Finding[] = []
  for (const { lesson, file } of lessonsOf(model)) {
    for (const item of lesson.items) {
      for (const example of item.examples) {
        const key = normalizeAnswer(example.text)
        if (key.split(' ').length < 2) continue
        const seen = first.get(key)
        if (seen === undefined) first.set(key, { lesson: lesson.id, item: item.id })
        else if (seen.lesson !== lesson.id) findings.push(error('duplicate-sentence', file, `"${example.text}" is the example of ${item.id} and of ${seen.item} in lesson ${seen.lesson}`, [seen.item, item.id]))
      }
    }
  }
  return findings
}

export const checkLevelRead = (model: PairModel): Finding[] => [...checkLessonChoices(model), ...checkRepeatedExamples(model)]
