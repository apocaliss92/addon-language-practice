import { describe, expect, it } from 'vitest'
import { sampleLock, sampleUnit } from '../../shared/content/__tests__/sample.js'
import type { Exercise } from '../../shared/content/exercise.js'
import type { UnitFile } from '../../shared/content/lesson.js'
import { build, codes } from './helpers.js'

const NO_LOCK = { ...sampleLock(), exercises: [] }

const choice = (id: string, options: readonly string[], answer: number): Exercise => ({
  id,
  items: ['hund'],
  skill: 'reading',
  activity: 'cards',
  explanation: 'Spiegazione.',
  type: 'choice',
  prompt: `Domanda ${id}?`,
  options: [...options],
  answer,
})

/** The sample unit whose only exercises are the given ones (and the typed ones it needs to stay a lesson). */
function withChoices(choices: readonly Exercise[]): UnitFile {
  const unit = sampleUnit()
  const lesson = unit.lessons[0]
  if (lesson === undefined) throw new Error('lesson')
  const typed = lesson.exercises.filter((e) => e.type !== 'choice' && e.type !== 'listening')
  return { ...unit, lessons: [{ ...lesson, exercises: [...typed, ...choices] }] }
}

const findings = (choices: readonly Exercise[]) => build({ unit: withChoices(choices), lock: NO_LOCK }).findings

describe('the right option, read over a whole lesson', () => {
  it('refuses a lesson whose right options mostly sit at one position', () => {
    const skewed = ['a', 'b', 'c', 'd'].map((s, i) => choice(`hund-und-katze-wahl-${s}`, ['Hund', 'Katze', 'Haus'], i === 3 ? 2 : 0))
    expect(codes(findings(skewed))).toContain('answer-position-lesson')
  })

  it('refuses a lesson of three questions that all have the right option at the same place', () => {
    const same = ['a', 'b', 'c'].map((s) => choice(`hund-und-katze-wahl-${s}`, ['Hund', 'Katze', 'Haus'], 1))
    expect(codes(findings(same))).toContain('answer-position-lesson')
  })

  it('accepts a lesson whose right options are spread', () => {
    const spread = ['a', 'b', 'c', 'd'].map((s, i) => choice(`hund-und-katze-wahl-${s}`, ['Hund', 'Katze', 'Haus'], i % 3))
    expect(codes(findings(spread))).not.toContain('answer-position-lesson')
  })

  it('counts the questions of a reading with the lesson, not as a lesson of their own', () => {
    const unit = withChoices(['a', 'b', 'c'].map((s, i) => choice(`hund-und-katze-wahl-${s}`, ['Hund', 'Katze', 'Haus'], i % 3)))
    const lesson = unit.lessons[0]
    if (lesson === undefined) throw new Error('lesson')
    const reading: Exercise = {
      id: 'hund-und-katze-lesen',
      items: ['hund'],
      skill: 'reading',
      activity: 'reading',
      explanation: 'Spiegazione.',
      type: 'reading',
      passage: 'Der Hund schläft. Die Katze ist klein.',
      questions: [0, 1].map((n) => ({ prompt: `Domanda ${n}?`, options: ['Hund', 'Katze', 'Haus'], answer: 0 })),
    }
    const skewed = { ...unit, lessons: [{ ...lesson, exercises: [...lesson.exercises, reading] }] }
    // two of the reading's answers join the first of the choices: three of five sit at position 1
    expect(codes(build({ unit: skewed, lock: NO_LOCK }).findings)).toContain('answer-position-lesson')
  })

  it('warns, and does not fail, when the right option is mostly the longest', () => {
    const long = ['a', 'b', 'c', 'd'].map((s, i) => choice(`hund-und-katze-wahl-${s}`, i % 3 === 0 ? ['Katze', 'Haus', 'Der Hund'] : ['Katze', 'Der Hund', 'Haus'], i % 3 === 0 ? 2 : 1))
    const out = findings(long)
    expect(out.find((f) => f.code === 'answer-longest')?.severity).toBe('warning')
  })
})

describe('an example sentence taught twice', () => {
  const twoLessons = (second: string): UnitFile => {
    const unit = sampleUnit()
    const lesson = unit.lessons[0]
    if (lesson === undefined) throw new Error('lesson')
    const other = {
      ...lesson,
      id: 'zweite-lektion',
      items: lesson.items.map((i) => ({ ...i, id: `${i.id}-zwei`, term: `${i.term}2`, examples: [{ text: second, translation: 'Il cane dorme.' }] })),
      exercises: [],
    }
    return { ...unit, lessons: [lesson, other] }
  }

  it('refuses the same example sentence in the items of two lessons', () => {
    expect(codes(build({ unit: twoLessons('Der Hund schläft.'), lock: NO_LOCK }).findings)).toContain('duplicate-sentence')
  })

  it('accepts another sentence', () => {
    expect(codes(build({ unit: twoLessons('Der Hund ist groß.'), lock: NO_LOCK }).findings)).not.toContain('duplicate-sentence')
  })
})
