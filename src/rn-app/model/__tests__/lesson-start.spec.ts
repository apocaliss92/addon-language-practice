import { describe, expect, it } from 'vitest'
import { emptyProgress, markExercise, type Progress } from '../../../shared/progress.js'
import { lessonStart } from '../lesson-start.js'

const NOW = new Date('2026-03-10T08:00:00.000Z')
const IDS = ['a', 'b', 'c', 'd']
const answered = (count: number): Progress => IDS.slice(0, count).reduce((p, id) => markExercise(p, 'lesson', id, 'right', NOW, 'Europe/Rome', IDS), emptyProgress('en-it', NOW))

describe('how a lesson is started', () => {
  it('a lesson never opened starts at its intro, from the first exercise', () => {
    expect(lessonStart(emptyProgress('en-it', NOW).completed.lesson, IDS)).toEqual({ kind: 'new', intro: true, doneIds: [] })
  })

  it('a lesson left half-way resumes at the next exercise and skips the intro', () => {
    expect(lessonStart(answered(2).completed.lesson, IDS)).toEqual({ kind: 'resume', intro: false, doneIds: ['a', 'b'] })
  })

  it('a lesson finished is started again from the intro and the first exercise', () => {
    expect(lessonStart(answered(4).completed.lesson, IDS)).toEqual({ kind: 'repeat', intro: true, doneIds: [] })
  })

  it('an exercise skipped counts as seen, so the lesson resumes after it', () => {
    const skipped = markExercise(emptyProgress('en-it', NOW), 'lesson', 'a', 'skipped', NOW, 'Europe/Rome', IDS)
    expect(lessonStart(skipped.completed.lesson, IDS)).toEqual({ kind: 'resume', intro: false, doneIds: ['a'] })
  })
})
