import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { UnitFileSchema, type Exercise, type LevelContent, type UnitFile } from '../../../shared/content-schema.js'
import { emptyProgress, markExercise } from '../../../shared/progress.js'
import { finishLesson } from '../../../shared/__tests__/fixtures.js'
import { continueTarget, levelPercent, unitRows, type UnitGap } from '../path.js'

/** Every exercise shown: the counts below are over the whole content. */
const ALL = { speak: true, recognise: true }
const NOW = new Date('2026-03-10T08:00:00.000Z')
const ZONE = 'Europe/Rome'
const read = (name: string): UnitFile => UnitFileSchema.parse(JSON.parse(readFileSync(new URL(`../../../../content/en-it/a1/${name}.json`, import.meta.url), 'utf8')))
const people = read('meeting-people')
const cafe = read('at-the-cafe')
const module: LevelContent = { id: 'en-it-a1', from: 'en', to: 'it', level: 'A1', title: 'A1', version: '1.0.0', units: [people, cafe] }
const fresh = emptyProgress('en-it', NOW)
const ids = (unit: UnitFile, lesson: number): string[] => (unit.lessons[lesson]?.exercises ?? []).map((e) => e.id)

/** `count` exercises of a lesson answered, the rest open: a lesson left half-way. */
function half(unit: UnitFile, lesson: number, count: number): typeof fresh {
  const all = ids(unit, lesson)
  const id = unit.lessons[lesson]?.id ?? ''
  return all.slice(0, count).reduce((p, exercise) => markExercise(p, id, exercise, 'right', NOW, ZONE, all), fresh)
}

describe('the rows of a unit list', () => {
  it('a fresh path has nothing done and offers the first lesson next', () => {
    const rows = unitRows(module, [], fresh, ALL)
    expect(rows.map((r) => r.kind === 'ready' && r.state)).toEqual(['not-started', 'not-started'])
    const first = rows[0]
    expect(first?.kind === 'ready' && first.lessons.map((l) => l.state)).toEqual(['next', 'open'])
  })

  it('a finished lesson is done in full even though no exercise outcome was kept', () => {
    const p = finishLesson(fresh, people.lessons[0]?.id ?? '', 0.9, NOW, ZONE)
    const first = unitRows(module, [], p, ALL)[0]
    expect(first?.kind === 'ready' && first.lessons[0]).toMatchObject({ state: 'done', done: 10, total: 10 })
    expect(first?.kind === 'ready' && first.lessons[1]?.state).toBe('next')
    expect(first?.kind === 'ready' && first.state).toBe('in-progress')
  })

  it('a lesson left half-way is in progress with its count, and a unit holding it is in progress', () => {
    const p = half(people, 1, 4)
    const first = unitRows(module, [], p, ALL)[0]
    expect(first?.kind === 'ready' && first.lessons[1]).toMatchObject({ state: 'in-progress', done: 4, total: 10 })
    expect(first?.kind === 'ready' && first.resume?.lesson.id).toBe(people.lessons[1]?.id)
  })

  it('every lesson done makes the unit done, with a full ring', () => {
    const p = people.lessons.reduce((acc, l) => finishLesson(acc, l.id, 0.9, NOW, ZONE), fresh)
    const first = unitRows(module, [], p, ALL)[0]
    expect(first).toMatchObject({ kind: 'ready', state: 'done', fraction: 1 })
  })

  it('puts a unit left out of the load back in its place, with the reason it was left out', () => {
    const gaps: UnitGap[] = [{ id: 'middle', title: 'The middle', position: 1, reason: 'damaged' }]
    const rows = unitRows(module, gaps, fresh, ALL)
    expect(rows.map((r) => (r.kind === 'ready' ? r.unit.id : r.id))).toEqual([people.id, 'middle', cafe.id])
    expect(rows.map((r) => r.number)).toEqual([1, 2, 3])
    expect(rows[1]).toMatchObject({ kind: 'gap', reason: 'damaged' })
  })

  it('a unit that could not be fetched is told apart from a damaged one', () => {
    const rows = unitRows(module, [{ id: 'x', title: 'X', position: 2, reason: 'unreachable' }], fresh, ALL)
    expect(rows[2]).toMatchObject({ kind: 'gap', reason: 'unreachable' })
  })
})

describe('where Continue goes', () => {
  it('goes to a lesson left half-way before the first one not started', () => {
    const p = half(people, 1, 4)
    expect(continueTarget(unitRows(module, [], p, ALL))?.lesson.lesson.id).toBe(people.lessons[1]?.id)
  })

  it('goes to the first lesson not finished, in path order', () => {
    const p = finishLesson(fresh, people.lessons[0]?.id ?? '', 0.9, NOW, ZONE)
    expect(continueTarget(unitRows(module, [], p, ALL))?.lesson.lesson.id).toBe(people.lessons[1]?.id)
  })

  it('skips a unit that is not on the device and is null when everything is done', () => {
    const all = module.units.flatMap((u) => u.lessons).reduce((acc, l) => finishLesson(acc, l.id, 0.9, NOW, ZONE), fresh)
    expect(continueTarget(unitRows(module, [], all, ALL))).toBeNull()
    const target = continueTarget(unitRows(module, [{ id: 'gone', title: 'Gone', position: 0, reason: 'unreachable' }], fresh, ALL))
    expect(target?.unit.unit.id).toBe(people.id)
  })
})

describe('the percent of a level', () => {
  const listed = [{ id: people.id, exercises: 20 }, { id: cafe.id, exercises: 12 }]

  it('counts exercises done over every exercise the hub lists', () => {
    const p = finishLesson(fresh, people.lessons[0]?.id ?? '', 0.9, NOW, ZONE)
    expect(levelPercent(module, listed, p, ALL)).toBe(Math.round((10 / 32) * 100))
  })

  it('is 0 for nothing done and never above 100', () => {
    expect(levelPercent(module, listed, fresh, ALL)).toBe(0)
    expect(levelPercent(module, [{ id: people.id, exercises: 1 }], finishLesson(fresh, people.lessons[0]?.id ?? '', 1, NOW, ZONE), ALL)).toBe(100)
  })

  it('is not a percent when a listed unit is not on the device: a guess is never drawn as a count', () => {
    const p = finishLesson(fresh, people.lessons[0]?.id ?? '', 0.9, NOW, ZONE)
    expect(levelPercent(module, [...listed, { id: 'not-fetched', exercises: 40 }], p, ALL)).toBeNull()
    expect(levelPercent({ ...module, units: [people] }, listed, p, ALL)).toBeNull()
  })
})

describe('a lesson with nothing this device can do', () => {
  const NO_SPEECH = { speak: false, recognise: false }
  const spokenOnly = { ...people.lessons[0]!, exercises: [{ id: 'say-it', items: [], skill: 'speaking', activity: 'speaking', explanation: 'Repeat it.', type: 'pronunciation', phrase: 'Guten Tag', meaning: 'Good day' } satisfies Exercise] }
  const only: LevelContent = { ...module, units: [{ ...people, lessons: [spokenOnly, people.lessons[1]!] }] }

  it('counts as done, so the path never waits on it as "next"', () => {
    const first = unitRows(only, [], fresh, NO_SPEECH)[0]
    expect(first?.kind === 'ready' && first.lessons.map((l) => l.state)).toEqual(['done', 'next'])
    expect(first?.kind === 'ready' && first.lessons[0]).toMatchObject({ total: 0, done: 0 })
    expect(continueTarget(unitRows(only, [], fresh, NO_SPEECH))?.lesson.lesson.id).toBe(people.lessons[1]?.id)
  })

  it('is a lesson to do again the day the device can speak', () => {
    const first = unitRows(only, [], fresh, ALL)[0]
    expect(first?.kind === 'ready' && first.lessons.map((l) => l.state)).toEqual(['next', 'open'])
  })
})

describe('a device that cannot speak or listen', () => {
  it('counts a lesson over the exercises it shows only, so a lesson answered without the spoken ones is done in full', () => {
    const lesson = people.lessons[0]
    const all = lesson?.exercises ?? []
    const shown = all.filter((e) => e.type !== 'pronunciation' && e.type !== 'listening' && e.type !== 'dictation')
    expect(shown.length).toBeLessThanOrEqual(all.length)
    const ids = shown.map((e) => e.id)
    const p = ids.reduce((acc, id) => markExercise(acc, lesson?.id ?? '', id, 'right', NOW, ZONE, ids), fresh)
    const first = unitRows(module, [], p, { speak: false, recognise: false })[0]
    expect(first?.kind === 'ready' && first.lessons[0]).toMatchObject({ state: 'done', done: ids.length, total: ids.length })
  })
})
