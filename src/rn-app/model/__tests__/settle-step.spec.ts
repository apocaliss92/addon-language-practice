import { describe, expect, it, vi } from 'vitest'
import * as make from './make.js'
import { advanceStep, continueOnce, once, storeStep } from '../settle-step.js'
import { recordResult, startSession } from '../session.js'

const fill = (id: string) => make.fill(id, 'Io ___.', ['sono'])

describe('storing an answer the moment it is checked', () => {
  it('stores the exercise that left, so leaving before Continue keeps it', () => {
    const stored = vi.fn()
    storeStep(recordResult(startSession([fill('a'), fill('b')]), 'right'), stored)
    expect(stored.mock.calls.map(([s]) => [s.exercise.id, s.outcome])).toEqual([['a', 'right']])
  })

  it('stores the wrong first attempt of an exercise that will be asked again', () => {
    const stored = vi.fn()
    storeStep(recordResult(startSession([fill('a')]), 'wrong'), stored)
    expect(stored.mock.calls.map(([s]) => [s.exercise.id, s.outcome])).toEqual([['a', 'wrong']])
  })

  it('goes on after a failed save: every exercise is still tried, and the failure is raised, not swallowed', () => {
    const stored = vi.fn().mockImplementationOnce(() => {
      throw new Error('disk full')
    })
    const step = { ...recordResult(startSession([fill('a')]), 'right'), waiting: [{ exercise: fill('b'), outcome: 'wrong' as const }] }
    expect(() => storeStep(step, stored)).toThrow('disk full')
    expect(stored).toHaveBeenCalledTimes(2)
  })
})

describe('Continue', () => {
  it('moves to the next exercise and finishes only when nothing is left to ask', () => {
    const advance = vi.fn()
    const finish = vi.fn()
    const first = recordResult(startSession([fill('a'), fill('b')]), 'right')
    advanceStep(first, { advance, finish })
    expect(advance).toHaveBeenCalledWith(first.session)
    expect(finish).not.toHaveBeenCalled()
    advanceStep(recordResult(first.session, 'right'), { advance, finish })
    expect(finish).toHaveBeenCalledTimes(1)
  })

  it('a double tap acts once', () => {
    const act = vi.fn()
    const press = once(act)
    press('step')
    press('step')
    expect(act).toHaveBeenCalledTimes(1)
  })
})

describe('Continue as the stage wires it', () => {
  it('runs the handler that is current when it is pressed, once, however many times it is pressed', () => {
    const first = vi.fn()
    const second = vi.fn()
    let current = first
    const press = continueOnce<number>(() => current)
    current = second
    press(1)
    press(2)
    expect(first).not.toHaveBeenCalled()
    expect(second.mock.calls).toEqual([[1]])
  })
})
