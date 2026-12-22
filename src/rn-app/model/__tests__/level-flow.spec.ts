import { describe, expect, it } from 'vitest'
import { emptyProgress, markExercise } from '../../../shared/progress.js'
import type { ContentModule } from '../../../shared/content-schema.js'
import { levelAfterProgress, wordIndex } from '../level-flow.js'
import { finishLesson } from '../../../shared/__tests__/fixtures.js'

const NOW = new Date('2026-03-10T08:00:00.000Z')

function module(level: 'A1' | 'A2', lessonIds: readonly string[]): ContentModule {
  return {
    schemaVersion: 1,
    id: `en-it-${level.toLowerCase()}`,
    from: 'en',
    to: 'it',
    level,
    title: level,
    version: '1.0.0',
    source: 'authored',
    units: [
      {
        id: `${level.toLowerCase()}-u1`,
        title: 'Unit',
        lessons: lessonIds.map((id) => ({
          id,
          title: id,
          skill: 'reading' as const,
          topic: 'personal' as const,
          grammar: 'g',
          words: [{ id: `w-${id}`, term: `term ${id}`, meaning: `meaning ${id}` }],
          exercises: [{ id: `e-${id}`, type: 'pronunciation' as const, phrase: 'p', meaning: 'm' }],
        })),
      },
    ],
  }
}

describe('levelAfterProgress', () => {
  const modules = [module('A1', ['a1-l1', 'a1-l2']), module('A2', ['a2-l1'])]

  it('keeps the level while a lesson of it is below the pass score', () => {
    let p = finishLesson(emptyProgress('en-it', NOW), 'a1-l1', 0.9, NOW, 'UTC')
    p = finishLesson(p, 'a1-l2', 0.5, NOW, 'UTC')
    expect(levelAfterProgress(p, modules, 'A1')).toBe('A1')
  })

  it('moves up to the next downloaded level once every unit of the current one is done', () => {
    let p = finishLesson(emptyProgress('en-it', NOW), 'a1-l1', 0.9, NOW, 'UTC')
    p = finishLesson(p, 'a1-l2', 0.7, NOW, 'UTC')
    expect(levelAfterProgress(p, modules, 'A1')).toBe('A2')
  })

  it('a level whose lessons were all skipped does not move up: a skip finishes a lesson, it does not pass it', () => {
    let p = emptyProgress('en-it', NOW)
    for (const id of ['a1-l1', 'a1-l2']) p = markExercise(p, id, `e-${id}`, 'skipped', NOW, 'UTC')
    expect(levelAfterProgress(p, modules, 'A1')).toBe('A1')
  })

  it('stays when the next level is not downloaded, and when the current level has no module', () => {
    let p = finishLesson(emptyProgress('en-it', NOW), 'a1-l1', 1, NOW, 'UTC')
    p = finishLesson(p, 'a1-l2', 1, NOW, 'UTC')
    expect(levelAfterProgress(p, [modules[0] as ContentModule], 'A1')).toBe('A1')
    expect(levelAfterProgress(p, [], 'A1')).toBe('A1')
  })
})

describe('wordIndex', () => {
  it('finds a word by id across modules', () => {
    const index = wordIndex([module('A1', ['a1-l1']), module('A2', ['a2-l1'])])
    expect(index.get('w-a2-l1')?.meaning).toBe('meaning a2-l1')
    expect(index.get('missing')).toBeUndefined()
  })
})
