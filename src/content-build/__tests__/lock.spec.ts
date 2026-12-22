import { describe, expect, it } from 'vitest'
import { modelOf } from '../model.js'
import { updateLock } from '../lock.js'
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
    const { lock, problems } = updateLock(modelWith(), null, {})
    expect(problems).toEqual([])
    expect(Object.keys(lock.items).toSorted()).toEqual(['aufstehen', 'hund', 'hund-begraben', 'katze'])
    expect(lock.lessons).toEqual(['hund-und-katze'])
    expect(lock.exercises).toHaveLength(10)
  })

  it('does not drop a published id the content lost, until the command names it', () => {
    const unit = sampleUnit()
    const lesson = unit.lessons[0]
    if (lesson === undefined) throw new Error('lesson')
    const lost = modelWith({ ...unit, lessons: [{ ...lesson, items: lesson.items.filter((i) => i.id !== 'katze'), exercises: lesson.exercises.map((e) => ({ ...e, items: ['hund'] })) }] })
    const refused = updateLock(lost, sampleLock(), {})
    expect(refused.problems.join(' ')).toContain('katze')
    const accepted = updateLock(lost, sampleLock(), { katze: 'merged into hund' })
    expect(accepted.problems).toEqual([])
    expect(accepted.lock.removed).toEqual([{ id: 'katze', reason: 'merged into hund' }])
    expect(accepted.lock.items['katze']).toBeUndefined()
  })

  it('refuses to write a lemma change and a removal of an id that is still in the content', () => {
    const changed = { ...sampleLock(), items: { ...sampleLock().items, hund: { term: 'Rüde' } } }
    expect(updateLock(modelWith(), changed, {}).problems.join(' ')).toContain('changed its lemma')
    expect(updateLock(modelWith(), sampleLock(), { hund: 'oops' }).problems.join(' ')).toContain('still in the content')
  })

  it('refuses an id that was removed and came back', () => {
    const removed = { ...sampleLock(), removed: [{ id: 'hund', reason: 'dropped' }] }
    expect(updateLock(modelWith(), removed, {}).problems.join(' ')).toContain('cannot be published again')
  })
})
