import { describe, expect, it } from 'vitest'
import { modelOf } from '../model.js'
import { updateLock, withRenames } from '../lock.js'
import { parseLockArgs } from '../lock-args.js'
import { applyIdMap } from '../../shared/id-maps.js'
import { emptyProgress } from '../../shared/progress.js'
import { sampleLock, sampleTree, sampleUnit } from '../../shared/content/__tests__/sample.js'
import type { Finding } from '../findings.js'
import type { PairTree } from '../tree.js'

function modelWith(unit = sampleUnit()) {
  const base = sampleTree().pairs[0] as PairTree
  const tree: PairTree = { ...base, levels: base.levels.map((l) => ({ ...l, units: [{ file: 'it-de/a1/tiere.json', json: unit }] })) }
  const findings: Finding[] = []
  const model = modelOf(tree, findings)
  if (model === null) throw new Error('model')
  return model
}

describe('updateLock', () => {
  it('records every id of the content when there is no lock yet', () => {
    const { lock, problems } = updateLock(modelWith(), null)
    expect(problems).toEqual([])
    expect(Object.keys(lock.items).toSorted()).toEqual(['aufstehen', 'hund', 'hund-begraben', 'katze'])
    expect(lock.lessons).toEqual(['hund-und-katze'])
    expect(lock.exercises).toHaveLength(11)
  })

  it('does not drop a published id the content lost, until the command names it', () => {
    const unit = sampleUnit()
    const lesson = unit.lessons[0]
    if (lesson === undefined) throw new Error('lesson')
    const lost = modelWith({ ...unit, lessons: [{ ...lesson, items: lesson.items.filter((i) => i.id !== 'katze'), exercises: lesson.exercises.map((e) => ({ ...e, items: ['hund'] })) }] })
    const refused = updateLock(lost, sampleLock())
    expect(refused.problems.join(' ')).toContain('katze')
    const accepted = updateLock(lost, sampleLock(), { removals: { katze: 'merged into hund' }, renames: {} })
    expect(accepted.problems).toEqual([])
    expect(accepted.lock.removed).toEqual([{ id: 'katze', reason: 'merged into hund' }])
    expect(accepted.lock.items['katze']).toBeUndefined()
  })

  it('refuses to write a lemma change and a removal of an id that is still in the content', () => {
    const changed = { ...sampleLock(), items: { ...sampleLock().items, hund: { term: 'Rüde' } } }
    expect(updateLock(modelWith(), changed).problems.join(' ')).toContain('changed its lemma')
    expect(updateLock(modelWith(), sampleLock(), { removals: { hund: 'oops' }, renames: {} }).problems.join(' ')).toContain('still in the content')
  })

  it('refuses an id that was removed and came back', () => {
    const removed = { ...sampleLock(), removed: [{ id: 'hund', reason: 'dropped' }] }
    expect(updateLock(modelWith(), removed).problems.join(' ')).toContain('cannot be published again')
  })
})

describe('renaming a respelled lemma', () => {
  const renamedModel = () => {
    const unit = sampleUnit()
    const lesson = unit.lessons[0]
    if (lesson === undefined) throw new Error('lesson')
    const items = lesson.items.map((i) => (i.id === 'katze' ? { ...i, id: 'katzze', term: 'Katzze' } : i))
    return modelWith({ ...unit, lessons: [{ ...lesson, items, exercises: lesson.exercises.map((e) => ({ ...e, items: e.items.map((id) => (id === 'katze' ? 'katzze' : id)) })) }] })
  }
  it('moves the id in the lock and keeps the old one from coming back', () => {
    const refused = updateLock(renamedModel(), sampleLock())
    expect(refused.problems.join(' ')).toContain('katze')
    const done = updateLock(renamedModel(), sampleLock(), { removals: {}, renames: { katze: 'katzze' } })
    expect(done.problems).toEqual([])
    expect(done.lock.items['katze']).toBeUndefined()
    expect(done.lock.items['katzze']).toEqual({ term: 'Katzze' })
    expect(done.lock.renamed).toEqual([{ from: 'katze', to: 'katzze' }])
  })
  it('writes the rename into the id map, which moves every facet of the card', () => {
    const map = withRenames(null, 'it-de', { katze: 'katzze' })
    expect(map.renames).toEqual({ katze: 'katzze' })
    const progress = { ...emptyProgress('it-de', new Date('2026-12-22T00:00:00Z')), cards: { 'katze:recognise': { due: 'd', stability: 1, difficulty: 1, reps: 1, lapses: 0, lastReview: null, state: 'review' as const }, 'katze:gender': { due: 'd', stability: 2, difficulty: 1, reps: 1, lapses: 0, lastReview: null, state: 'review' as const } } }
    expect(Object.keys(applyIdMap(progress, map).cards).toSorted()).toEqual(['katzze:gender', 'katzze:recognise'])
  })
})

describe('the arguments of content:lock', () => {
  it('are named, in any order', () => {
    const a = parseLockArgs(['--pair', 'it-de', '--remove', 'a=gone', '--rename', 'b=c', '--first'])
    const b = parseLockArgs(['--first', '--rename=b=c', '--remove=a=gone', '--pair=it-de'])
    expect(a).toEqual(b)
    expect(a).toMatchObject({ pair: 'it-de', first: true, removals: { a: 'gone' }, renames: { b: 'c' }, errors: [] })
  })
  it('names what is wrong', () => {
    expect(parseLockArgs(['it-de']).errors.length).toBeGreaterThan(0)
    expect(parseLockArgs(['--pair', 'it-de', '--remove', 'noreason']).errors.join()).toContain('--remove')
  })
})
