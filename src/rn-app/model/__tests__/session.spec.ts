import { describe, expect, it } from 'vitest'
import type { Exercise } from '../../../shared/content-schema.js'
import * as make from './make.js'
import { shuffledOrder } from '../../../shared/shuffle.js'
import { choiceOrder } from '../choice-order.js'
import { isShown } from '../shown.js'
import { attemptOf, currentExercise, groupOf, isOver, MAX_ASKS, progressOf, heldSkips, openSession, recordResult, skipGroup, startSession, summarise, type SkillGroup, type Step } from '../session.js'

const fill = (id: string): Exercise => make.fill(id, 'Io ___.', ['sono'])
const listening: Exercise = make.listening('l1', 'Come stai?', ['How are you?', 'Where are you?'], 0)
const speak = (id: string): Exercise => make.pronunciation(id, 'Piacere', 'Nice to meet you')
const choice: Exercise = make.choice('c1', 'Which is "cat"?', ['cane', 'gatto', 'topo', 'pesce'], 1)

describe('a lesson session', () => {
  it('asks a wrong exercise again before the lesson ends, and scores the first attempt', () => {
    let s = startSession([fill('a'), fill('b')])
    s = recordResult(s, 'wrong').session
    expect(currentExercise(s)?.id).toBe('b')
    s = recordResult(s, 'right').session
    expect(currentExercise(s)?.id).toBe('a')
    expect(isOver(s)).toBe(false)
    const last = recordResult(s, 'right')
    expect(last.settled.map((x) => [x.exercise.id, x.outcome])).toEqual([['a', 'wrong']])
    expect(isOver(last.session)).toBe(true)
    expect(summarise(last.session).score).toBe(0.5)
  })

  it('does not settle a wrong exercise until it is right or asked MAX_ASKS times', () => {
    let s = startSession([fill('a')])
    for (let i = 1; i < MAX_ASKS; i += 1) {
      const step = recordResult(s, 'almost')
      expect(step.settled).toEqual([])
      s = step.session
    }
    expect(attemptOf(s, 'a')).toBe(MAX_ASKS - 1)
    const final = recordResult(s, 'wrong')
    expect(final.settled).toHaveLength(1)
    expect(isOver(final.session)).toBe(true)
  })

  it('asks once where nothing is taught (maxAsks 1)', () => {
    const step = recordResult(startSession([fill('a')], [], 1), 'wrong')
    expect(step.settled).toHaveLength(1)
    expect(isOver(step.session)).toBe(true)
  })

  it('resumes: the exercises already done are not asked again', () => {
    const s = startSession([fill('a'), fill('b'), fill('c')], ['a', 'b'])
    expect(s.queue).toEqual(['c'])
  })

  it('does not score a pronunciation and settles it as ungraded', () => {
    const s = startSession([speak('p'), fill('a')])
    const step = recordResult(s, 'ungraded')
    expect(step.settled[0]?.outcome).toBe('ungraded')
    const done = recordResult(step.session, 'right').session
    expect(summarise(done)).toMatchObject({ right: 1, wrong: 0, score: 1 })
  })
})

describe('skipping speaking or listening for the session', () => {
  it('skips the exercise on screen and every other of its group, and only that group', () => {
    const s = startSession([speak('p1'), fill('a'), listening, speak('p2'), fill('b')])
    const step = skipGroup(s, 'speaking')
    expect(step.settled.map((x) => [x.exercise.id, x.outcome])).toEqual([['p1', 'skipped'], ['p2', 'skipped']])
    expect(step.session.queue).toEqual(['a', 'l1', 'b'])
    expect(step.session.skipped).toEqual(['speaking'])
    expect(groupOf(listening)).toBe('listening')
  })

  it('is neither right nor wrong: out of the score, not asked again, and the lesson can finish', () => {
    let s = startSession([listening, fill('a')])
    s = skipGroup(s, 'listening').session
    s = recordResult(s, 'right').session
    expect(isOver(s)).toBe(true)
    expect(summarise(s)).toMatchObject({ score: 1, right: 1, wrong: 0, skipped: 1 })
  })

  it('a lesson of only skipped exercises still ends, with nothing graded', () => {
    const s = skipGroup(startSession([speak('p1'), listening]), 'speaking')
    const t = skipGroup(s.session, 'listening')
    expect(isOver(t.session)).toBe(true)
    expect(summarise(t.session)).toMatchObject({ right: 0, wrong: 0, skipped: 2, score: null })
  })

  it('keeps the wrong first attempt of a listening exercise that was waiting to be asked again', () => {
    let s = startSession([listening, fill('a')])
    s = recordResult(s, 'wrong').session
    const step = skipGroup(s, 'listening')
    expect(step.settled.map((x) => x.outcome)).toEqual(['wrong'])
    expect(summarise(step.session).wrong).toBe(1)
  })

  it('lives in the session only: a new session asks again', () => {
    const first = skipGroup(startSession([speak('p1')]), 'speaking').session
    expect(first.skipped).toEqual(['speaking'])
    expect(startSession([speak('p1')]).skipped).toEqual([])
    expect(currentExercise(startSession([speak('p1')]))?.id).toBe('p1')
  })
})

describe('choiceOrder', () => {
  it('is a permutation of the options, the same for the same seed', () => {
    const order = choiceOrder(choice, 'run-1:0')
    expect([...order].sort()).toEqual([0, 1, 2, 3])
    expect(choiceOrder(choice, 'run-1:0')).toEqual(order)
  })

  it('differs between attempts, and puts the right answer in more than one place', () => {
    const shown = new Set<number>()
    for (let attempt = 0; attempt < 40; attempt += 1) shown.add(choiceOrder(choice, `x:${attempt}`).indexOf(choice.type === 'choice' ? choice.answer : -1))
    expect(shown.size).toBeGreaterThan(1)
    expect(choiceOrder(choice, 'a')).not.toEqual(choiceOrder(choice, 'b'))
  })

  it('is empty for an exercise without options', () => {
    expect(choiceOrder(fill('a'), 's')).toEqual([])
  })
})

const SILENT: { readonly speak: boolean; readonly recognise: boolean } = { speak: false, recognise: false }
const shownWith = (caps: { readonly speak: boolean; readonly recognise: boolean }) => (e: Exercise): boolean => isShown(e, caps)

type Caps = { readonly speak: boolean; readonly recognise: boolean }
const open = (exercises: Exercise[], doneIds: string[] = [], caps: Caps = SILENT, held: readonly SkillGroup[] = []): Step => openSession(exercises, { doneIds, maxAsks: MAX_ASKS, shown: shownWith(caps), held })

describe('exercises that are not shown (speech is not released)', () => {
  it('leave the queue at once and are never settled, so nothing about them is stored', () => {
    const step = open([fill('a'), speak('p1'), listening, fill('b')])
    expect(step.settled).toEqual([])
    expect(step.session.queue).toEqual(['a', 'b'])
    expect(step.session.skipped).toEqual([])
    expect(step.session.first).toEqual({})
  })

  it('never block the end: a lesson of only hidden exercises is over, with nothing graded, nothing skipped and nothing stored', () => {
    const step = open([speak('p1'), listening])
    expect(isOver(step.session)).toBe(true)
    expect(step.settled).toEqual([])
    expect(summarise(step.session)).toMatchObject({ right: 0, wrong: 0, skipped: 0, score: null })
    expect(progressOf(step.session)).toEqual({ done: 0, total: 0 })
  })

  it('stay out of the progress count: n of m counts the shown exercises only', () => {
    let s = open([fill('a'), speak('p1'), fill('b')]).session
    expect(progressOf(s)).toEqual({ done: 0, total: 2 })
    s = recordResult(s, 'wrong').session
    expect(progressOf(s)).toEqual({ done: 0, total: 2 })
    s = recordResult(s, 'right').session
    expect(progressOf(s)).toEqual({ done: 1, total: 2 })
  })

  it('count a resumed lesson from where it stood', () => {
    expect(progressOf(open([fill('a'), speak('p1'), fill('b')], ['a']).session)).toEqual({ done: 1, total: 2 })
  })

  it('are asked once the device can do them', () => {
    const step = open([speak('p1'), listening], [], { speak: true, recognise: true })
    expect(step.session.queue).toEqual(['p1', 'l1'])
    expect(step.settled).toEqual([])
  })
})

describe('a skip the learner made, on resume', () => {
  const lesson = [fill('a'), speak('p1'), listening, speak('p2'), fill('b')]
  const both = { speak: true, recognise: true }

  it('is read from the stored skipped outcome of a group', () => {
    expect(heldSkips({ p1: 'skipped', a: 'right' }, lesson)).toEqual(['speaking'])
    expect(heldSkips({ p1: 'right', l1: 'wrong' }, lesson)).toEqual([])
    expect(heldSkips({ l1: 'skipped', p1: 'skipped' }, lesson).toSorted()).toEqual(['listening', 'speaking'])
  })

  it('holds for the rest of the lesson: the group is skipped again, stored, the other group still asked', () => {
    const step = open(lesson, ['a', 'p1'], both, ['speaking'])
    expect(step.settled.map((x) => [x.exercise.id, x.outcome])).toEqual([['p2', 'skipped']])
    expect(step.session.skipped).toEqual(['speaking'])
    expect(step.session.queue).toEqual(['l1', 'b'])
  })

  it('a lesson of the next run (no stored skip) asks the group again', () => {
    expect(open(lesson, [], both, heldSkips({}, lesson)).session.queue).toEqual(['a', 'p1', 'l1', 'p2', 'b'])
  })
})

describe('an exercise answered wrong and not yet asked again', () => {
  it('is reported as waiting with its wrong first attempt, so it can be stored before the learner leaves', () => {
    const s = startSession([fill('a'), fill('b')])
    const step = recordResult(s, 'wrong')
    expect(step.settled).toEqual([])
    expect(step.waiting.map((x) => [x.exercise.id, x.outcome])).toEqual([['a', 'wrong']])
  })
  it('reports nothing waiting for a right answer, for the retry that settles it, or after the last ask', () => {
    const s = startSession([fill('a')], [], 2)
    expect(recordResult(s, 'right').waiting).toEqual([])
    const again = recordResult(s, 'wrong').session
    expect(recordResult(again, 'right').waiting).toEqual([])
    expect(recordResult(again, 'wrong').waiting).toEqual([])
  })
})

describe('a mistake that was reviewed', () => {
  it('counts only an exercise answered wrong first and right on a later ask, never one still wrong at the end', () => {
    let s = startSession([fill('a'), fill('b')], [], 2)
    s = recordResult(s, 'wrong').session
    s = recordResult(s, 'wrong').session
    s = recordResult(s, 'right').session
    s = recordResult(s, 'wrong').session
    expect(summarise(s)).toMatchObject({ wrong: 2, recovered: 1 })
  })
})

describe('the choice order of a match', () => {
  it('is a permutation fixed by its seed', () => {
    const a = shuffledOrder(5, 'x:0')
    expect([...a].sort()).toEqual([0, 1, 2, 3, 4])
    expect(shuffledOrder(5, 'x:0')).toEqual(a)
  })
})
