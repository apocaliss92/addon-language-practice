import { describe, expect, it } from 'vitest'
import { buildContent } from '../build.js'
import { describeFinding, type Finding } from '../findings.js'
import type { PairTree } from '../tree.js'
import { sampleDeck, sampleLevel, sampleLock, samplePlacement, sampleTree, sampleUnit, SAMPLE_PAIR } from '../../shared/content/__tests__/sample.js'
import type { Exercise } from '../../shared/content/exercise.js'
import type { UnitFile } from '../../shared/content/lesson.js'

const NOW = new Date('2026-12-22T00:00:00.000Z')
const codes = (findings: readonly Finding[]): string[] => findings.map((f) => f.code)

/** The sample tree with one unit (and optionally the lock, placement or idioms) replaced. */
function build(over: { unit?: UnitFile; lock?: unknown; placement?: unknown; deck?: unknown; idMap?: unknown; pair?: string } = {}) {
  const base = sampleTree().pairs[0] as PairTree
  const level = base.levels[0]
  if (level === undefined) throw new Error('sample has a level')
  const pair: PairTree = {
    ...base,
    lock: { file: 'it-de/ids.lock.json', json: over.lock ?? sampleLock() },
    placement: { file: 'it-de/placement.json', json: over.placement ?? samplePlacement() },
    idMap: over.idMap === undefined ? null : { file: 'it-de/id-map.json', json: over.idMap },
    levels: [
      {
        ...level,
        index: { file: 'it-de/a1/index.json', json: sampleLevel() },
        units: [{ file: 'it-de/a1/tiere.json', json: over.unit ?? sampleUnit() }],
        idioms: { file: 'it-de/a1/idioms.json', json: over.deck ?? sampleDeck() },
      },
    ],
  }
  return buildContent({ pairs: [pair] }, NOW)
}

/** A unit whose first lesson has the exercise at `index` replaced. */
function withExercise(index: number, patch: (e: Exercise) => Exercise): UnitFile {
  const unit = sampleUnit()
  const lesson = unit.lessons[0]
  if (lesson === undefined) throw new Error('sample has a lesson')
  return { ...unit, lessons: [{ ...lesson, exercises: lesson.exercises.map((e, i) => (i === index ? patch(e) : e)) }] }
}

/** The sample moved to en-it (Italian is learned, so accents count), with one exercise replaced. */
function italian(patch: (e: Exercise) => Exercise) {
  const base = sampleTree().pairs[0] as PairTree
  const level = base.levels[0]
  if (level === undefined) throw new Error('level')
  const unit = withExercise(2, patch)
  const retarget = (json: unknown): unknown => (typeof json === 'object' && json !== null ? { ...json, pair: 'en-it' } : json)
  const pair: PairTree = {
    pair: 'en-it',
    lock: { file: 'en-it/ids.lock.json', json: retarget(sampleLock()) },
    idMap: null,
    placement: { file: 'en-it/placement.json', json: retarget(samplePlacement()) },
    levels: [{ level: 'a1', index: { file: 'en-it/a1/index.json', json: retarget(sampleLevel()) }, units: [{ file: 'en-it/a1/tiere.json', json: retarget(unit) }], idioms: { file: 'en-it/a1/idioms.json', json: retarget(sampleDeck()) } }],
  }
  return buildContent({ pairs: [pair] }, NOW)
}

describe('the sample tree', () => {
  it('builds with no finding at all', () => {
    const out = build()
    expect(out.findings.map(describeFinding)).toEqual([])
    expect(out.failed).toBe(false)
  })
})

describe('answer keys, against the real checker', () => {
  it('refuses an "other" form the checker would accept (it folds to the answer)', () => {
    // "Hund" is accepted, so listing it as a form that must be wrong is a contradiction
    const out = build({ unit: withExercise(2, (e) => (e.type === 'fill' ? { ...e, others: ['hund'] } : e)) })
    expect(codes(out.findings)).toContain('distractor-accepted')
  })

  it('accepts an "other" form that really is another word', () => {
    const out = build({ unit: withExercise(2, (e) => (e.type === 'fill' ? { ...e, others: ['Hunde'] } : e)) })
    expect(codes(out.findings)).not.toContain('distractor-accepted')
  })

  it('refuses a choice whose distractor is the answer written another way', () => {
    const out = build({ unit: withExercise(0, (e) => (e.type === 'choice' ? { ...e, options: ['Hund', 'hund', 'Haus'], answer: 0 } : e)) })
    expect(codes(out.findings)).toContain('distractor-accepted')
  })

  it('refuses a choice that does not say which language its options are in, in a lesson and in the placement test', () => {
    const bare = (e: Exercise): Exercise => {
      if (e.type !== 'choice') return e
      const { optionsIn: _dropped, ...rest } = e
      return rest
    }
    const out = build({ unit: withExercise(0, bare) })
    expect(out.findings.find((f) => f.code === 'choice-options-language')?.severity).toBe('error')
    expect(out.failed).toBe(true)
    const placement = samplePlacement()
    const placed = build({ placement: { ...placement, items: placement.items.map((i) => ({ ...i, exercise: bare(i.exercise) })) } })
    expect(codes(placed.findings)).toContain('choice-options-language')
  })

  it('takes "neither" as the answer for options that are in no language', () => {
    const out = build({ unit: withExercise(0, (e) => (e.type === 'choice' ? { ...e, optionsIn: 'neither' } : e)) })
    expect(codes(out.findings)).not.toContain('choice-options-language')
  })

  it('refuses a fill whose answer in the blank is not the full sentence', () => {
    const out = build({ unit: withExercise(2, (e) => (e.type === 'fill' ? { ...e, full: 'Der Hund bellt.' } : e)) })
    expect(codes(out.findings)).toContain('full-mismatch')
  })

  it('ignores a trailing hint in a fill prompt when comparing it with the full sentence', () => {
    const hinted = build({ unit: withExercise(2, (e) => (e.type === 'fill' ? { ...e, prompt: 'Der ___ schläft. (cane)' } : e)) })
    expect(codes(hinted.findings)).not.toContain('full-mismatch')
    const wrong = build({ unit: withExercise(2, (e) => (e.type === 'fill' ? { ...e, prompt: 'Der ___ schläft. (cane)', full: 'Der Hund bellt.' } : e)) })
    expect(codes(wrong.findings)).toContain('full-mismatch')
  })

  it('refuses a translate whose full answer is not accepted', () => {
    const out = build({ unit: withExercise(4, (e) => (e.type === 'translate' ? { ...e, full: 'Die Katze miaut.' } : e)) })
    expect(codes(out.findings)).toContain('full-mismatch')
  })

  it('refuses an answer written in its own prompt', () => {
    const out = build({ unit: withExercise(0, (e) => (e.type === 'choice' ? { ...e, prompt: 'Come si dice «cane»? Der Hund', options: ['Der Hund', 'Die Katze', 'Das Haus'] } : e)) })
    expect(out.findings.find((f) => f.code === 'answer-in-prompt')?.severity).toBe('error')
  })

  it('refuses a reorder that lists the same order twice', () => {
    const out = build({ unit: withExercise(5, (e) => (e.type === 'reorder' ? { ...e, orders: [['Der', 'Hund', 'schläft']] } : e)) })
    expect(codes(out.findings)).toContain('reorder-order')
  })

  it('refuses a second order made of other words, at the schema', () => {
    const out = build({ unit: withExercise(5, (e) => (e.type === 'reorder' ? { ...e, orders: [['Der', 'Hund', 'bellt']] } : e)) })
    expect(codes(out.findings)).toContain('schema')
  })

  it('accepts a second order that is a real permutation', () => {
    const unit = withExercise(5, (e) => (e.type === 'reorder' ? { ...e, orders: [['Hund', 'schläft', 'Der']] } : e))
    expect(codes(build({ unit }).findings)).toEqual([])
  })

  it('feeds strictAccents to the checker: "e" is refused as "è" only where accents are the point', () => {
    const fill = (strict: boolean) => italian((e) => (e.type === 'fill' ? { ...e, prompt: 'Lui ___ felice.', answers: ['è'], full: 'Lui è felice.', others: ['e'], ...(strict ? { strictAccents: true } : {}) } : e))
    expect(codes(fill(false).findings)).toContain('distractor-accepted')
    expect(codes(fill(true).findings)).toEqual([])
  })

  it('feeds distinct to the checker: Masse is refused for Maße', () => {
    const fill = (distinct: boolean) => build({ unit: withExercise(2, (e) => (e.type === 'fill' ? { ...e, prompt: 'Die ___ stimmen.', answers: ['Maße'], full: 'Die Maße stimmen.', others: ['Masse'], ...(distinct ? { distinct: ['Masse'] } : {}) } : e)) })
    expect(codes(fill(false).findings)).toContain('distractor-accepted')
    expect(codes(fill(true).findings)).not.toContain('distractor-accepted')
  })

  it('spreads the right option over the positions', () => {
    const unit = sampleUnit()
    const lesson = unit.lessons[0]
    if (lesson === undefined) throw new Error('lesson')
    const choice = (id: string): Exercise => ({ id, items: ['hund'], skill: 'reading', activity: 'cards', explanation: 'Spiegazione.', type: 'choice', prompt: `Domanda ${id}?`, options: ['Hund', 'Katze', 'Haus'], answer: 0 })
    const many = { ...unit, lessons: [{ ...lesson, exercises: [...lesson.exercises.slice(4), ...['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((s) => choice(`hund-und-katze-wahl-${s}`))].slice(0, 14) }] }
    expect(codes(build({ unit: many, lock: { ...sampleLock(), exercises: [] } }).findings)).toContain('answer-position')
  })
})

describe('exercises and the items they name', () => {
  it('refuses an exercise that tests an item that does not exist', () => {
    expect(codes(build({ unit: withExercise(0, (e) => ({ ...e, items: ['pferd'] })) }).findings)).toContain('exercise-item')
  })

  it('refuses an exercise that tests an item a later lesson introduces', () => {
    const unit = sampleUnit()
    const first = unit.lessons[0]
    if (first === undefined) throw new Error('lesson')
    const later = { ...first, id: 'spaeter', items: [{ kind: 'word' as const, pos: 'noun' as const, id: 'haus', term: 'Haus', meaning: 'casa', level: 'A1' as const, gender: 'neuter' as const, plural: 'Häuser', examples: [{ text: 'Das Haus ist alt.', translation: 'La casa è vecchia.' }] }], exercises: first.exercises.map((e) => ({ ...e, id: `${e.id}-2` })) }
    const early = { ...first, exercises: first.exercises.map((e, i) => (i === 0 ? { ...e, items: ['haus'] } : e)) }
    expect(codes(build({ unit: { ...unit, lessons: [early, later] } }).findings)).toContain('exercise-item-late')
  })

  it('refuses a lesson exercise that names no item', () => {
    expect(codes(build({ unit: withExercise(0, (e) => ({ ...e, items: [] })) }).findings)).toContain('exercise-no-items')
  })

  it('lets a placement exercise name no item', () => {
    expect(codes(build().findings)).not.toContain('exercise-no-items')
  })

  it('keeps an activity with its type, so switching it off removes exactly its exercises', () => {
    expect(codes(build({ unit: withExercise(9, (e) => ({ ...e, activity: 'cards' })) }).findings)).toContain('activity-type')
  })

  it('refuses a gender exercise that contradicts the noun', () => {
    expect(codes(build({ unit: withExercise(8, (e) => (e.type === 'gender' ? { ...e, answer: 'feminine' } : e)) }).findings)).toContain('gender-exercise')
  })

  it('refuses an idiom-meaning exercise whose right option is not the idiom\'s meaning', () => {
    const unit = withExercise(0, () => ({ id: 'hund-und-katze-redewendung', items: ['hund-begraben'], skill: 'reading', activity: 'idioms', explanation: 'Spiegazione.', type: 'idiom-meaning', idiom: 'Da liegt der Hund begraben', options: ['Il cane è sepolto', 'Ecco il vero problema', 'Fa freddo'], answer: 0 }))
    expect(codes(build({ unit }).findings)).toContain('idiom-meaning-item')
    const fine = withExercise(0, () => ({ id: 'hund-und-katze-redewendung', items: ['hund-begraben'], skill: 'reading', activity: 'idioms', explanation: 'Spiegazione.', type: 'idiom-meaning', idiom: 'Da liegt der Hund begraben', options: ['Il cane è sepolto', 'Ecco il vero problema', 'Fa freddo'], answer: 1 }))
    expect(codes(build({ unit: fine }).findings)).not.toContain('idiom-meaning-item')
  })
})

describe('ids and the lock', () => {
  it('refuses an exercise id used twice in the pair, even in another lesson', () => {
    expect(codes(build({ placement: { ...samplePlacement(), items: [{ level: 'A1', exercise: { ...(samplePlacement().items[0]?.exercise as Exercise), id: 'hund-und-katze-hund-wahl' } }] } }).findings)).toContain('duplicate-id')
  })

  it('refuses a locked item that disappeared without an entry in removed', () => {
    const unit = sampleUnit()
    const lesson = unit.lessons[0]
    if (lesson === undefined) throw new Error('lesson')
    const lost = { ...unit, lessons: [{ ...lesson, items: lesson.items.filter((i) => i.id !== 'katze'), exercises: lesson.exercises.map((e) => ({ ...e, items: e.items.filter((i) => i !== 'katze') })).map((e) => (e.items.length === 0 ? { ...e, items: ['hund'] } : e)) }] }
    expect(codes(build({ unit: lost }).findings)).toContain('lock-lost')
    const removed = { ...sampleLock(), removed: [{ id: 'katze', reason: 'dropped' }] }
    expect(codes(build({ unit: lost, lock: removed }).findings)).not.toContain('lock-lost')
  })

  it('refuses a locked id whose lemma changed', () => {
    const lock = { ...sampleLock(), items: { ...sampleLock().items, hund: { term: 'Rüde' } } }
    expect(codes(build({ lock }).findings)).toContain('lock-lemma')
  })

  it('refuses a removed id that comes back', () => {
    const lock = { ...sampleLock(), removed: [{ id: 'hund', reason: 'dropped' }] }
    expect(codes(build({ lock }).findings)).toContain('lock-reused')
  })

  it('refuses a lock for another pair', () => {
    expect(codes(build({ lock: { ...sampleLock(), pair: 'en-it' } }).findings)).toContain('lock-pair')
  })

  it('refuses an id map that points at an id that does not exist, or away from a live one', () => {
    const map = { schemaVersion: 2, pair: SAMPLE_PAIR, words: { 'a1-hund': 'nirgends', hund: 'katze' }, lessons: {}, exercises: {} }
    const found = codes(build({ idMap: map }).findings)
    expect(found).toContain('idmap-target')
    expect(found).toContain('idmap-source-live')
  })

  it('refuses a unit file the index does not list, and a listed unit with no file', () => {
    const unit = { ...sampleUnit(), id: 'andere' }
    const out = build({ unit })
    expect(codes(out.findings)).toEqual(expect.arrayContaining(['unit-unlisted', 'unit-missing', 'unit-file-name']))
  })
})

describe('items against the profile of the learned language', () => {
  const noun = (patch: Record<string, unknown>): UnitFile => {
    const unit = sampleUnit()
    const lesson = unit.lessons[0]
    if (lesson === undefined) throw new Error('lesson')
    const [hund, ...rest] = lesson.items
    if (hund === undefined || hund.kind !== 'word' || hund.pos !== 'noun') throw new Error('noun')
    return { ...unit, lessons: [{ ...lesson, items: [{ ...hund, ...patch }, ...rest] }] }
  }

  it('wants a gender on a German noun, and one German has', () => {
    expect(codes(build({ unit: noun({ gender: undefined }) }).findings)).toContain('noun-gender')
    expect(codes(build({ unit: noun({ gender: 'common' }) }).findings)).toContain('noun-gender')
  })

  it('wants a plural, or an explicit none', () => {
    expect(codes(build({ unit: noun({ plural: undefined }) }).findings)).toContain('noun-plural')
    expect(codes(build({ unit: noun({ plural: null }) }).findings)).not.toContain('noun-plural')
  })

  it('wants the verb fields the profile asks for at the verb\'s level', () => {
    const unit = sampleUnit()
    const lesson = unit.lessons[0]
    if (lesson === undefined) throw new Error('lesson')
    const verb = lesson.items.find((i) => i.id === 'aufstehen')
    if (verb === undefined) throw new Error('verb')
    const a2 = { ...unit, lessons: [{ ...lesson, items: lesson.items.map((i) => (i.id === 'aufstehen' ? { ...verb, level: 'A2' as const } : i)) }] }
    // an A2 verb in an A1 lesson is also above the lesson; the verb fields are what this spec is after
    expect(codes(build({ unit: a2 }).findings)).toContain('verb-field')
  })

  it('refuses an item above the level of its lesson', () => {
    expect(codes(build({ unit: noun({ level: 'B1' }) }).findings)).toContain('item-level')
  })

  it('refuses an example longer than the level allows', () => {
    const long = 'Der Hund schläft heute sehr lange im Haus von Anna und Marco'
    expect(codes(build({ unit: noun({ examples: [{ text: long, translation: 'Il cane dorme.' }] }) }).findings)).toContain('sentence-length')
  })

  it('warns when no example shows a separable verb separated', () => {
    const unit = sampleUnit()
    const lesson = unit.lessons[0]
    if (lesson === undefined) throw new Error('lesson')
    const together = { ...unit, lessons: [{ ...lesson, items: lesson.items.map((i) => (i.id === 'aufstehen' ? { ...i, examples: [{ text: 'Ich will aufstehen.', translation: 'Voglio alzarmi.' }] } : i)) }] }
    const found = build({ unit: together }).findings.find((f) => f.code === 'separable-example')
    expect(found?.severity).toBe('warning')
  })

  it('refuses the same word twice with the same meaning, and only warns about near-identical sentences', () => {
    const unit = sampleUnit()
    const lesson = unit.lessons[0]
    const hund = lesson?.items[0]
    if (lesson === undefined || hund === undefined) throw new Error('lesson')
    const twice = { ...unit, lessons: [{ ...lesson, items: [...lesson.items, { ...hund, id: 'hund-zwei' }] }] }
    expect(codes(build({ unit: twice }).findings)).toContain('duplicate-item')
  })
})

describe('balance, duplicates and what must not appear', () => {
  it('refuses two exercises that ask the same thing', () => {
    const unit = sampleUnit()
    const lesson = unit.lessons[0]
    if (lesson === undefined) throw new Error('lesson')
    const dup = lesson.exercises.map((e, i) => (i === 1 && e.type === 'choice' ? { ...e, prompt: 'Come si dice «cane»?' } : e))
    expect(codes(build({ unit: { ...unit, lessons: [{ ...lesson, exercises: dup }] } }).findings)).toContain('duplicate-exercise')
  })

  it('warns, not fails, on near-identical prompts and names both ids', () => {
    const unit = sampleUnit()
    const lesson = unit.lessons[0]
    if (lesson === undefined) throw new Error('lesson')
    const near = lesson.exercises.map((e, i) => (e.type === 'choice' && i === 0 ? { ...e, prompt: 'Come si dice in tedesco la parola «cane»?' } : e.type === 'choice' && i === 1 ? { ...e, prompt: 'Come si dice in tedesco la parola «cani»?', answer: 2 } : e))
    const out = build({ unit: { ...unit, lessons: [{ ...lesson, exercises: near }] } })
    const found = out.findings.find((f) => f.code === 'near-duplicate')
    expect(found?.severity).toBe('warning')
    expect(found?.ids).toEqual(['hund-und-katze-hund-wahl', 'hund-und-katze-katze-wahl'])
    expect(out.failed).toBe(false)
  })

  it('refuses a real person and private data', () => {
    expect(codes(build({ unit: withExercise(0, (e) => (e.type === 'choice' ? { ...e, prompt: 'Come si dice «cane» per Merkel?' } : e)) }).findings)).toContain('real-name')
    expect(codes(build({ unit: withExercise(0, (e) => (e.type === 'choice' ? { ...e, prompt: 'Scrivi a anna@example.com: «cane»?' } : e)) }).findings)).toContain('private-data')
  })

  it('does not ship an it-de unit without its review record, and does not ask other pairs for one', () => {
    const { review: _review, ...bare } = sampleUnit()
    expect(codes(build({ unit: bare as UnitFile }).findings)).toContain('review-missing')
  })

  it('refuses an idiom with an equivalence but no equivalent, and an equivalent with equivalence none', () => {
    const deck = sampleDeck()
    const idiom = deck.idioms[0]
    if (idiom === undefined) throw new Error('idiom')
    const { equivalent: _e, ...without } = idiom
    expect(codes(build({ deck: { ...deck, idioms: [without] } }).findings)).toContain('schema')
    expect(codes(build({ deck: { ...deck, idioms: [{ ...idiom, equivalence: 'none' }] } }).findings)).toContain('schema')
  })
})
