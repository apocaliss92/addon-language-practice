import { describe, expect, it, vi } from 'vitest'
import * as make from './make.js'
import { openLesson } from '../lesson-open.js'
import { mountFlow, settleAndAdvance, skipAndAdvance } from '../player-flow.js'
import { recordResult, startSession, type Session, type Settled } from '../session.js'

const fill = (id: string) => make.fill(id, 'Io ___.', ['sono'])
const none = { speak: false, recognise: false }
const all = { speak: true, recognise: true }
const failing = (): never => {
  throw new Error('disk full')
}

function ends(store: (settled: Settled) => void = () => {}) {
  return { store: vi.fn<(settled: Settled) => void>(store), advance: vi.fn<(session: Session) => void>(), finish: vi.fn<(session: Session) => void>() }
}

describe('a silent run (the placement test) settles an answer and moves on', () => {
  it('stores the answer, then shows the next exercise', () => {
    const e = ends()
    const step = recordResult(startSession([fill('a'), fill('b')], [], 1), 'right')
    settleAndAdvance(step, e)
    expect(e.store).toHaveBeenCalledTimes(1)
    expect(e.advance).toHaveBeenCalledWith(step.session)
    expect(e.finish).not.toHaveBeenCalled()
  })

  it('moves on even if the store throws, and raises the failure afterwards', () => {
    const e = ends(failing)
    const step = recordResult(startSession([fill('a'), fill('b')], [], 1), 'wrong')
    expect(() => settleAndAdvance(step, e)).toThrow('disk full')
    expect(e.advance).toHaveBeenCalledWith(step.session)
  })

  it('finishes the run on the last answer even if the store throws', () => {
    const e = ends(failing)
    expect(() => settleAndAdvance(recordResult(startSession([fill('a')], [], 1), 'right'), e)).toThrow('disk full')
    expect(e.finish).toHaveBeenCalledTimes(1)
  })
})

describe('a skip', () => {
  const lesson = [make.pronunciation('p', 'Ciao', 'Hello'), fill('a')]

  it('stores the skipped exercise and shows the next one', () => {
    const e = ends()
    const opened = openLesson(lesson, undefined, all, 3)
    skipAndAdvance(opened.step.session, 'speaking', e)
    expect(e.store.mock.calls.map(([s]) => [s.exercise.id, s.outcome])).toEqual([['p', 'skipped']])
    expect(e.advance.mock.calls[0]?.[0]).toMatchObject({ queue: ['a'], skipped: ['speaking'] })
  })

  it('moves on even if the store throws: the learner is never held on an exercise they chose to skip', () => {
    const e = ends(failing)
    const opened = openLesson(lesson, undefined, all, 3)
    expect(() => skipAndAdvance(opened.step.session, 'speaking', e)).toThrow('disk full')
    expect(e.advance.mock.calls[0]?.[0]).toMatchObject({ queue: ['a'], skipped: ['speaking'] })
  })
})

describe('what runs when the player mounts', () => {
  it('stores the hidden-exercise settlements it was given and does not finish a lesson with something to ask', () => {
    const e = ends()
    mountFlow(openLesson([fill('a')], undefined, none, 3), e)
    expect(e.finish).not.toHaveBeenCalled()
  })

  it('finishes at once a lesson with nothing left to ask, even if storing a held skip throws', () => {
    const e = ends(failing)
    const opened = openLesson([make.pronunciation('p', 'Ciao', 'Hello')], undefined, none, 3)
    expect(opened.over).toBe(true)
    mountFlow(opened, e)
    expect(e.finish).toHaveBeenCalledTimes(1)
    const withHeld = { ...opened, step: { ...opened.step, settled: [{ exercise: fill('x'), outcome: 'skipped' as const }] } }
    expect(() => mountFlow(withHeld, e)).toThrow('disk full')
    expect(e.finish).toHaveBeenCalledTimes(2)
  })
})
