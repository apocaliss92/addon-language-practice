/** The second review of the content format (planning#1396, P2 step A): each spec fails without its fix. */
import { describe, expect, it } from 'vitest'
import { sampleLock, sampleUnit } from '../../shared/content/__tests__/sample.js'
import type { UnitFile } from '../../shared/content/lesson.js'
import { build, codes } from './helpers.js'

/** The sample unit with one item respelled: the id, the term and every exercise that names it. */
function respelled(from: string, to: string, term: string): UnitFile {
  const unit = sampleUnit()
  return {
    ...unit,
    lessons: unit.lessons.map((lesson) => ({
      ...lesson,
      items: lesson.items.map((i) => (i.id === from ? { ...i, id: to, term } : i)),
      exercises: lesson.exercises.map((e) => ({ ...e, items: e.items.map((id) => (id === from ? to : id)) })),
    })),
  }
}

/** The lock after `katze` was published and then respelled `katzze`. */
function renamedLock() {
  const lock = sampleLock()
  const { katze: _gone, ...items } = lock.items
  return { ...lock, items: { ...items, katzze: { term: 'Katzze' } }, renamed: [{ from: 'katze', to: 'katzze' }] }
}

const idMap = (renames: Record<string, string>) => ({ schemaVersion: 2, pair: 'it-de', words: {}, lessons: {}, exercises: {}, renames })

describe('a rename in the lock', () => {
  it('needs the id map to move the progress: rename-no-idmap', () => {
    const out = build({ unit: respelled('katze', 'katzze', 'Katzze'), lock: renamedLock() })
    expect(codes(out.findings)).toContain('rename-no-idmap')
    const wrong = build({ unit: respelled('katze', 'katzze', 'Katzze'), lock: renamedLock(), idMap: idMap({ katze: 'something-else' }) })
    expect(codes(wrong.findings)).toContain('rename-no-idmap')
  })

  it('is satisfied by the id map that carries it', () => {
    const out = build({ unit: respelled('katze', 'katzze', 'Katzze'), lock: renamedLock(), idMap: idMap({ katze: 'katzze' }) })
    expect(codes(out.findings)).not.toContain('rename-no-idmap')
    expect(codes(out.findings)).not.toContain('lock-rename')
    expect(codes(out.findings)).not.toContain('lock-reused')
  })

  it('must point at an id that exists: lock-rename', () => {
    const lock = { ...sampleLock(), renamed: [{ from: 'katz', to: 'nowhere' }] }
    const out = build({ lock, idMap: idMap({ katz: 'nowhere' }) })
    expect(codes(out.findings)).toContain('lock-rename')
  })

  it('may be renamed again: the end of the chain must exist, not each hop', () => {
    const lock = sampleLock()
    const { katze: _gone, ...items } = lock.items
    const chained = { ...lock, items: { ...items, katzzze: { term: 'Katzzze' } }, renamed: [{ from: 'katze', to: 'katzze' }, { from: 'katzze', to: 'katzzze' }] }
    const out = build({ unit: respelled('katze', 'katzzze', 'Katzzze'), lock: chained, idMap: idMap({ katze: 'katzze', katzze: 'katzzze' }) })
    expect(codes(out.findings)).not.toContain('lock-rename')
    // a chain that ends nowhere is still refused
    const broken = build({ unit: respelled('katze', 'katzzze', 'Katzzze'), lock: { ...chained, renamed: [{ from: 'katze', to: 'katzze' }, { from: 'katzze', to: 'nowhere' }] }, idMap: idMap({ katze: 'katzze', katzze: 'nowhere' }) })
    expect(codes(broken.findings)).toContain('lock-rename')
  })

  it('never lets the old id come back: lock-reused', () => {
    const lock = { ...sampleLock(), renamed: [{ from: 'katze', to: 'hund' }] }
    const out = build({ lock, idMap: idMap({ katze: 'hund' }) })
    expect(out.findings.filter((f) => f.code === 'lock-reused').map((f) => f.ids)).toContainEqual(['katze'])
  })
})

describe('the sense suffix of a word id', () => {
  it('is refused on a lemma with a single sense: hund-tier', () => {
    const out = build({ unit: respelled('hund', 'hund-tier', 'Hund'), lock: { ...sampleLock(), items: { ...sampleLock().items, 'hund-tier': { term: 'Hund' } } } })
    const found = out.findings.filter((f) => f.code === 'item-id-format')
    expect(found.map((f) => f.message).join(' ')).toContain('one sense')
  })

  it('is required, and accepted, on the second sense of a lemma', () => {
    const unit = sampleUnit()
    const lesson = unit.lessons[0]
    const hund = lesson?.items.find((i) => i.id === 'hund')
    if (lesson === undefined || hund === undefined) throw new Error('sample')
    const second = { ...hund, id: 'hund-mensch', meaning: 'tipo losco' }
    const out = build({ unit: { ...unit, lessons: [{ ...lesson, items: [...lesson.items, second] }] } })
    expect(out.findings.filter((f) => f.code === 'item-id-format')).toEqual([])
  })
})

describe('the shape of a lesson', () => {
  it('is an authoring rule the validator reports, not part of the format', () => {
    const unit = sampleUnit()
    const lesson = unit.lessons[0]
    if (lesson === undefined) throw new Error('sample')
    const out = build({ unit: { ...unit, lessons: [{ ...lesson, exercises: lesson.exercises.slice(0, 9) }] } })
    expect(codes(out.findings)).toContain('lesson-shape')
    expect(codes(out.findings)).not.toContain('schema')
  })
})
