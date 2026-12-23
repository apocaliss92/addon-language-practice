import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { UnitFileSchema } from '../../shared/content/lesson.js'
import type { Exercise } from '../../shared/content/exercise.js'
import { gradeExercise, isRight, type Answer } from '../../rn-app/model/grade.js'
import type { TextRules } from '../../shared/answer-check.js'

const unit = UnitFileSchema.parse(JSON.parse(readFileSync(new URL('../../../content/it-de/a1/kennenlernen.json', import.meta.url), 'utf8')))

/** The learner writes in the taught language for fill, translate and dictation. */
function rulesOf(exercise: Exercise): TextRules {
  return {
    language: 'de',
    ...('strictAccents' in exercise && exercise.strictAccents !== undefined ? { strictAccents: exercise.strictAccents } : {}),
    ...('distinct' in exercise && exercise.distinct !== undefined ? { distinct: exercise.distinct } : {}),
    ...('others' in exercise && exercise.others !== undefined ? { others: exercise.others } : {}),
  }
}

/** Every answer the content lists as right, as the player would receive it. */
function rightAnswers(exercise: Exercise): readonly Answer[] {
  switch (exercise.type) {
    case 'choice':
    case 'listening':
      return [{ kind: 'index', value: exercise.answer }]
    case 'fill':
    case 'translate':
    case 'dictation':
      return exercise.answers.map((value): Answer => ({ kind: 'text', value }))
    case 'reorder':
      return [exercise.answer, ...(exercise.orders ?? [])].map((value): Answer => ({ kind: 'words', value }))
    case 'gender':
      return [exercise.answer, ...(exercise.alsoAnswer === undefined ? [] : [exercise.alsoAnswer])].map((value): Answer => ({ kind: 'gender', value }))
    default:
      return []
  }
}

describe('it-de A1 kennenlernen, played through the player grading', () => {
  const exercises = unit.lessons.flatMap((lesson) => lesson.exercises)

  it('has the five lessons it promises', () => {
    expect(unit.lessons).toHaveLength(5)
    expect(exercises).toHaveLength(65)
  })

  it('grades every listed right answer right, in every exercise the player asks', () => {
    let played = 0
    for (const exercise of exercises) {
      for (const answer of rightAnswers(exercise)) {
        played++
        expect(isRight(gradeExercise(exercise, answer, rulesOf(exercise)).grade), `${exercise.id}: ${JSON.stringify(answer)}`).toBe(true)
      }
    }
    expect(played).toBeGreaterThan(60)
  })

  it('grades every wrong option of a choice or a listening wrong', () => {
    for (const exercise of exercises) {
      if (exercise.type !== 'choice' && exercise.type !== 'listening') continue
      exercise.options.forEach((_, index) => {
        if (index === exercise.answer) return
        expect(gradeExercise(exercise, { kind: 'index', value: index }, rulesOf(exercise)).grade, `${exercise.id}: option ${index}`).toBe('wrong')
      })
    }
  })

  it('never lets a pronunciation the phone did not fully understand count as right or wrong', () => {
    for (const exercise of exercises) {
      if (exercise.type === 'pronunciation') expect(gradeExercise(exercise, { kind: 'spoken', complete: false }, rulesOf(exercise)).grade).toBe('ungraded')
    }
  })
})
