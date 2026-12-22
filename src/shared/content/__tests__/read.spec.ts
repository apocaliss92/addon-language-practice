/** Strict in the build, tolerant on the phone, from one definition (planning#1396 review). */
import { describe, expect, it } from 'vitest'
import { emptyProgress, lessonDone, lessonFinished, markExercise } from '../../progress.js'
import { CatalogSchema } from '../catalog.js'
import { EXERCISE_TYPES, ExerciseSchema } from '../exercise.js'
import { UnitFileSchema } from '../lesson.js'
import { ContentUnreadableError, contentOrThrow, readContent, readPlacement, readUnit } from '../read.js'
import { samplePlacement, sampleUnit } from './sample.js'

const NOW = new Date('2026-12-22T08:00:00.000Z')
const raw = (): Record<string, unknown> => JSON.parse(JSON.stringify(sampleUnit()))
const lessonsOf = (value: Record<string, unknown>): Record<string, unknown>[] => (Array.isArray(value['lessons']) ? value['lessons'] : [])
const exercisesOf = (lesson: Record<string, unknown> | undefined): Record<string, unknown>[] => (lesson !== undefined && Array.isArray(lesson['exercises']) ? lesson['exercises'] : [])

describe('one definition, read two ways', () => {
  it('the build refuses a key it does not know, the phone ignores it, at any depth', () => {
    const unit = raw()
    unit['futureField'] = 1
    const lesson = lessonsOf(unit)[0]
    if (lesson === undefined) throw new Error('lesson')
    lesson['nested'] = { x: 1 }
    const first = exercisesOf(lesson)[0]
    if (first === undefined) throw new Error('exercise')
    first['hint2'] = 'new'
    expect(UnitFileSchema.safeParse(unit).success).toBe(false)
    const read = readUnit(unit)
    expect(read.ok).toBe(true)
    if (!read.ok) return
    expect(read.value.lessons[0]?.exercises[0]).not.toHaveProperty('hint2')
    expect(read.skipped).toEqual([])
  })

  it('lists every exercise type the schema has, so no kind is skipped by mistake', () => {
    const declared = ExerciseSchema.options.map((o) => o.shape.type.value).toSorted()
    expect([...EXERCISE_TYPES].toSorted()).toEqual(declared)
  })
})

describe('the version comes first', () => {
  it('names a file written for a newer app, whatever else is in it', () => {
    const read = readUnit({ schemaVersion: 3, lessons: 'something this app has never seen' })
    expect(read).toEqual({ ok: false, reason: 'needs-newer-app', found: 3 })
    expect(readContent(CatalogSchema, { schemaVersion: 9 })).toEqual({ ok: false, reason: 'needs-newer-app', found: 9 })
    expect(readPlacement({ schemaVersion: 4 })).toMatchObject({ ok: false, reason: 'needs-newer-app' })
  })

  it('throws a typed error a caller can tell from a network failure', () => {
    const thrown = (() => {
      try {
        contentOrThrow(readUnit({ schemaVersion: 3 }))
      } catch (error) {
        return error
      }
      return null
    })()
    expect(thrown).toBeInstanceOf(ContentUnreadableError)
    expect(thrown instanceof ContentUnreadableError && thrown.failure.reason).toBe('needs-newer-app')
  })

  it('calls a file it cannot make sense of unreadable, with the reason', () => {
    const read = readUnit({ schemaVersion: 2, pair: 'it-de' })
    expect(read).toMatchObject({ ok: false, reason: 'unreadable' })
  })
})

describe('an exercise of a kind this app does not know', () => {
  const withFuture = (): Record<string, unknown> => {
    const unit = raw()
    const lesson = lessonsOf(unit)[0]
    if (lesson === undefined) throw new Error('lesson')
    lesson['exercises'] = [...exercisesOf(lesson), { id: 'hund-und-katze-future', type: 'speech-bubble', items: ['hund'], whatever: true }]
    return unit
  }

  it('is skipped by name and the other exercises of the unit are kept', () => {
    const unit = withFuture()
    const before = exercisesOf(lessonsOf(unit)[0]).length - 1
    expect(UnitFileSchema.safeParse(unit).success).toBe(false)
    const read = readUnit(unit)
    expect(read.ok).toBe(true)
    if (!read.ok) return
    expect(read.value.lessons[0]?.exercises).toHaveLength(before)
    expect(read.skipped).toEqual([{ kind: 'exercise', lessonId: 'hund-und-katze', exerciseId: 'hund-und-katze-future', type: 'speech-bubble' }])
  })

  it('does not stop the lesson from being finished, and is never recorded as done', () => {
    const read = readUnit(withFuture())
    if (!read.ok) throw new Error('readable')
    const lesson = read.value.lessons[0]
    if (lesson === undefined) throw new Error('lesson')
    const ids = lesson.exercises.map((e) => e.id)
    let progress = emptyProgress('it-de', NOW)
    for (const id of ids) progress = markExercise(progress, lesson.id, id, 'right', NOW, 'UTC', ids)
    expect(lessonFinished(progress, lesson.id, ids)).toBe(true)
    expect(lessonDone(progress, lesson)).toBe(true)
    expect(Object.keys(progress.completed[lesson.id]?.outcomes ?? {})).not.toContain('hund-und-katze-future')
  })

  it('drops a lesson that has nothing this app can play, and refuses a unit left with no lesson', () => {
    const unit = raw()
    const lesson = lessonsOf(unit)[0]
    if (lesson === undefined) throw new Error('lesson')
    const only = { ...lesson, id: 'only-future', exercises: [{ id: 'only-future-a', type: 'speech-bubble' }] }
    unit['lessons'] = [...lessonsOf(unit), only]
    const read = readUnit(unit)
    expect(read.ok && read.value.lessons.map((l) => l.id)).toEqual(['hund-und-katze'])
    expect(read.ok && read.skipped.map((s) => s.kind)).toEqual(['exercise', 'lesson'])
    unit['lessons'] = [only]
    expect(readUnit(unit)).toMatchObject({ ok: false, reason: 'unreadable' })
  })

  it('is skipped in the placement test the same way', () => {
    const test: Record<string, unknown> = JSON.parse(JSON.stringify(samplePlacement()))
    const items = Array.isArray(test['items']) ? test['items'] : []
    test['items'] = [...items, { level: 'A1', exercise: { id: 'placement-x', type: 'speech-bubble' } }]
    const read = readPlacement(test)
    expect(read.ok && read.value.items).toHaveLength(items.length)
    expect(read.ok && read.skipped).toHaveLength(1)
  })

  it('is not the same as damage: a missing or non-string type, or a null entry, is unreadable data with its path', () => {
    const damage = (entry: unknown) => {
      const unit = withFuture()
      const lesson = lessonsOf(unit)[0]
      if (lesson === undefined) throw new Error('lesson')
      lesson['exercises'] = [...exercisesOf(lesson), entry]
      return readUnit(unit)
    }
    const count = exercisesOf(lessonsOf(withFuture())[0]).length
    expect(damage({ id: 'x', items: ['hund'] })).toMatchObject({ ok: false, reason: 'unreadable', message: expect.stringContaining(`lessons.0.exercises.${count}`) })
    expect(damage({ id: 'x', type: 7 })).toMatchObject({ ok: false, reason: 'unreadable' })
    expect(damage(null)).toMatchObject({ ok: false, reason: 'unreadable', message: expect.stringContaining(`lessons.0.exercises.${count}`) })
    const test: Record<string, unknown> = JSON.parse(JSON.stringify(samplePlacement()))
    const items = Array.isArray(test['items']) ? test['items'] : []
    for (const exercise of [{ id: 'p' }, null, { id: 'p', type: 3 }]) {
      expect(readPlacement({ ...test, items: [...items, { level: 'A1', exercise }] })).toMatchObject({ ok: false, reason: 'unreadable', message: expect.stringContaining(`items.${items.length}.exercise`) })
    }
  })

  it('does not hide a real fault in a known kind', () => {
    const unit = raw()
    const first = exercisesOf(lessonsOf(unit)[0])[0]
    if (first === undefined) throw new Error('exercise')
    delete first['explanation']
    expect(readUnit(unit)).toMatchObject({ ok: false, reason: 'unreadable' })
  })
})
