import { describe, expect, it } from 'vitest'
import type { Lesson, LevelContent } from '../../../shared/content-schema.js'
import { emptyProgress, type Progress } from '../../../shared/progress.js'
import { settleInLesson } from '../lesson-settle.js'
import type { Outcome } from '../session.js'
import * as make from './make.js'

const NOW = new Date('2026-03-10T08:00:00.000Z')
const ZONE = 'Europe/Rome'
const ALL = { speak: true, recognise: true }

function lessonOf(id: string, count: number): Lesson {
  return {
    id,
    title: id,
    canDo: 'I can.',
    topic: 'personal',
    grammar: 'g',
    intro: { text: 'Intro.', examples: [{ text: 'a', translation: 'b' }, { text: 'c', translation: 'd' }] },
    items: [],
    exercises: Array.from({ length: count }, (_, i) => make.fill(`${id}-${i}`, 'Io ___.', ['sono'])),
  }
}

function level(name: 'A1' | 'A2', lessons: readonly Lesson[]): LevelContent {
  return { id: `en-it-${name.toLowerCase()}`, from: 'en', to: 'it', level: name, title: name, version: '1.0.0', units: [{ schemaVersion: 2, pair: 'en-it', level: name, id: `${name}-u`, title: 'U', lessons: [...lessons] }] }
}

const first = lessonOf('l1', 2)
const levels = [level('A1', [first]), level('A2', [lessonOf('l2', 2)])]

function settle(progress: Progress, index: number, outcome: Outcome = 'right'): Progress {
  const exercise = first.exercises[index]
  if (exercise === undefined) throw new Error('no such exercise')
  return settleInLesson(progress, levels, first, { exercise, outcome }, NOW, ZONE, ALL)
}

describe('the level follows each settled exercise, not only the end of the player', () => {
  it('moves up when the last exercise of the last lesson of the level is answered, with no Continue after it', () => {
    const p = { ...emptyProgress('en-it', NOW), level: 'A1' as const }
    const half = settle(p, 0)
    expect(half.level).toBe('A1')
    const done = settle(half, 1)
    expect(done.level).toBe('A2')
  })

  it('a first answer does not give a learner without a level one; finishing the first lesson does, as it always did', () => {
    const p = emptyProgress('en-it', NOW)
    expect(settle(p, 0).level).toBeNull()
    expect(settle(settle(p, 0), 1).level).toBe('A2')
  })

  it('stays put when the level is not finished, and writes nothing for the level then', () => {
    const p = { ...emptyProgress('en-it', NOW), level: 'A1' as const }
    const after = settle(p, 0, 'wrong')
    expect(after.level).toBe('A1')
    expect(after.completed['l1']?.outcomes['l1-0']).toBe('wrong')
  })
})
