import { describe, expect, it } from 'vitest'
import { MAX_REVIEW_WORDS, capWords, liveWords, type StoredWord } from '../dictionary/review-words.js'
import { RATING } from '../fsrs.js'
import { assemble, headOf, keysOf, layoutOf, valuesToWrite } from '../layout.js'
import { addDictionaryWord, addWords, emptyProgress, isWordInReview, mergeProgress, reviewWord, type Progress } from '../progress.js'
import { MAX_WORDS_PER_OP, ProgressOpSchema, applyOps, diffOps, type ProgressOp } from '../progress-ops.js'
import { coalesceOutbox } from '../sync.js'

/** What one stored value may weigh on the phone (`storage-budget.spec.ts`). */
const MAX_VALUE_BYTES = 256 * 1024

const NOW = new Date('2026-03-10T08:00:00.000Z')
const LATER = new Date('2026-03-11T08:00:00.000Z')
const FAHREN = { term: 'fahren', meaning: 'andare, guidare', pos: 'verb' } as const
const FAHRT = { term: 'Fahrt', meaning: 'viaggio, corsa', pos: 'noun', gender: 'feminine' } as const

let counter = 0
const newId = (): string => `op${(counter += 1)}`

function added(progress: Progress, id: string, word: Parameters<typeof addDictionaryWord>[2], now: Date): Progress {
  const result = addDictionaryWord(progress, id, word, now)
  if (!result.ok) throw new Error(result.reason)
  return result.progress
}

/** A document as the app wrote it before dictionary words existed: cards and a lesson's worth of answers, no words. */
function before(): Progress {
  const withCards = addWords(emptyProgress('it-de', NOW), [{ id: 'hund:recognise' }, { id: 'katze:recognise' }], NOW)
  return reviewWord(withCards, 'hund:recognise', RATING.good, NOW, 'UTC')
}

function stored(progress: Progress): Progress {
  const layout = layoutOf(progress)
  const read = assemble(progress.pair, layout.head, [...layout.cards.values()], [...layout.lessons.values()], NOW, 'UTC', layout.mistakes, layout.words)
  if (read === null) throw new Error('unreadable')
  expect(read.dropped).toEqual([])
  return read.progress
}

describe('a dictionary word in review', () => {
  it('is kept with what its card shows, and gets a card due now under its stable id', () => {
    const progress = added(before(), 'wd.de.fahren.0000001', FAHREN, LATER)
    expect(progress.words).toEqual({ 'wd.de.fahren.0000001': { ...FAHREN, at: LATER.toISOString() } })
    expect(progress.cards['wd.de.fahren.0000001:recognise']).toMatchObject({ due: LATER.toISOString(), reps: 0 })
    expect(Object.keys(progress.cards)).toHaveLength(3)
  })

  it('added twice is added once: the card and its history stay', () => {
    const once = reviewWord(added(before(), 'wd.de.fahren.0000001', FAHREN, NOW), 'wd.de.fahren.0000001:recognise', RATING.good, NOW, 'UTC')
    const twice = addDictionaryWord(once, 'wd.de.fahren.0000001', { ...FAHREN, meaning: 'altro' }, LATER)
    expect(twice).toEqual({ ok: true, progress: once })
  })

  it('the stored term is part of the identity: an id that names another word is not in review, and adding it puts the new word there', () => {
    const once = added(before(), 'wd.de.fahren.0000001', FAHREN, NOW)
    expect(isWordInReview(once, 'wd.de.fahren.0000001', 'fahren')).toBe(true)
    expect(isWordInReview(once, 'wd.de.fahren.0000001', 'Fahren')).toBe(false)
    expect(isWordInReview(once, 'wd.de.fahrt.0000001', 'fahren')).toBe(false)
    const other = added(once, 'wd.de.fahren.0000001', { term: 'Fahren', meaning: 'la guida', pos: 'noun' }, NOW)
    expect(other.words['wd.de.fahren.0000001']).toEqual({ term: 'Fahren', meaning: 'la guida', pos: 'noun', at: '2026-03-10T08:00:00.001Z' })
    expect(Object.keys(other.words)).toHaveLength(1)
  })

  it('refuses an id that is not a dictionary word, and a list that is full', () => {
    expect(addDictionaryWord(before(), 'hund', FAHREN, NOW)).toEqual({ ok: false, reason: 'not-a-dictionary-word' })
    let full = before()
    for (let i = 0; i < MAX_REVIEW_WORDS; i += 1) full = added(full, `wd.de.wort${i}.0000001`, FAHRT, NOW)
    expect(addDictionaryWord(full, 'wd.de.fahren.0000001', FAHREN, NOW)).toEqual({ ok: false, reason: 'full' })
  })
})

describe('saved progress', () => {
  it('a document written before dictionary words existed reads as it was, with no words', () => {
    const old = before()
    const layout = layoutOf(old)
    // What the earlier app stored: a head with no word list in it, and no value for the words.
    expect(JSON.parse(headOf(old))).not.toHaveProperty('words')
    expect(layout.words).toBeNull()
    expect([...valuesToWrite(null, old).keys()]).not.toContain(keysOf('it-de').words)
    const read = assemble('it-de', layout.head, [...layout.cards.values()], [...layout.lessons.values()], NOW, 'UTC', layout.mistakes)
    expect(read?.progress).toEqual(old)
    expect(read?.dropped).toEqual([])
  })

  it('the words are a stored value of their own: adding one rewrites it and one card shard, and leaves the others', () => {
    const old = before()
    const next = added(old, 'wd.de.fahren.0000001', FAHREN, NOW)
    const keys = keysOf('it-de')
    const written = [...valuesToWrite(old, next).keys()]
    expect(written).toContain(keys.words)
    expect(written.filter((key) => key !== keys.words && key !== keys.head)).toHaveLength(1)
    expect(keys.all()).toContain(keys.words)
    expect(stored(next)).toEqual(next)
  })

  it('a full list of the longest words stays under the size one stored value may have', () => {
    const words: Record<string, StoredWord> = {}
    for (let i = 0; i < MAX_REVIEW_WORDS; i += 1) words[`wd.de.${'w'.repeat(56)}${String(i).padStart(4, '0')}.zzzzzzz`] = { term: 'ß'.repeat(80), meaning: 'è'.repeat(120), pos: 'interjection', gender: 'masculine', at: NOW.toISOString() }
    const text = layoutOf({ ...before(), words }).words ?? ''
    expect(Buffer.byteLength(text, 'utf8')).toBeLessThanOrEqual(MAX_VALUE_BYTES)
  })

  it('a word list that cannot be read is left out and named, the rest is kept', () => {
    const next = added(before(), 'wd.de.fahren.0000001', FAHREN, NOW)
    const layout = layoutOf(next)
    const read = assemble('it-de', layout.head, [...layout.cards.values()], [...layout.lessons.values()], NOW, 'UTC', layout.mistakes, '{not json')
    expect(read?.dropped).toEqual([{ part: 'words', count: 1 }])
    expect(read?.progress.words).toEqual({})
    expect(read?.progress.cards).toEqual(next.cards)
  })
})

describe('a dictionary word between the phone and the hub', () => {
  it('travels as one words operation and one cards operation, and applying them twice changes nothing more', () => {
    const local = added(before(), 'wd.de.fahren.0000001', FAHREN, NOW)
    const ops = diffOps(before(), local, newId)
    expect(ops.map((op) => op.op)).toEqual(['cards', 'words'])
    const hub = applyOps(before(), ops, [], LATER)
    expect(hub.progress.words).toEqual(local.words)
    expect(hub.progress.cards).toEqual(local.cards)
    const again = applyOps(hub.progress, ops.map((op) => ({ ...op, id: newId() })), hub.appliedIds, LATER)
    expect(again.progress.words).toEqual(local.words)
    expect(again.progress.cards).toEqual(local.cards)
  })

  it('survives the queue of unsent changes being squeezed', () => {
    const first = diffOps(before(), added(before(), 'wd.de.fahren.0000001', FAHREN, NOW), newId)
    const second = diffOps(before(), added(before(), 'wd.de.fahrt.0000001', FAHRT, LATER), newId)
    const words = coalesceOutbox([...first, ...second], newId).filter((op): op is Extract<ProgressOp, { op: 'words' }> => op.op === 'words')
    expect(words).toHaveLength(1)
    expect(Object.keys(words[0]?.words ?? {}).toSorted()).toEqual(['wd.de.fahren.0000001', 'wd.de.fahrt.0000001'])
  })

  it('two phones that added words merge to the same list whichever comes first', () => {
    const a = added(added(before(), 'wd.de.fahren.0000001', FAHREN, NOW), 'wd.de.fahrt.0000001', FAHRT, NOW)
    const b = added(before(), 'wd.de.fahren.0000001', { ...FAHREN, meaning: 'guidare' }, LATER)
    expect(mergeProgress(a, b).words).toEqual(mergeProgress(b, a).words)
    expect(liveWords(mergeProgress(a, b).words)['wd.de.fahren.0000001']?.meaning).toBe('guidare')
    expect(Object.keys(mergeProgress(a, b).words)).toHaveLength(2)
  })

  it('a list past the bound is cut the same way on every copy: the oldest go', () => {
    const words: Record<string, StoredWord> = {}
    for (let i = 0; i < MAX_REVIEW_WORDS + 3; i += 1) words[`wd.de.wort${i}.0000001`] = { term: 'Wort', meaning: 'parola', at: new Date(NOW.getTime() + i * 1000).toISOString() }
    const cut = capWords(words)
    expect(Object.keys(cut)).toHaveLength(MAX_REVIEW_WORDS)
    expect(cut).not.toHaveProperty('wd.de.wort0.0000001')
    expect(cut).not.toHaveProperty('wd.de.wort2.0000001')
    expect(cut).toHaveProperty('wd.de.wort3.0000001')
    expect(capWords(Object.fromEntries(Object.entries(words).toReversed()))).toEqual(cut)
  })

  it('the hub refuses a words operation on an id that is not a dictionary word, an overlong text, and too many at once', () => {
    const word = { ...FAHREN, at: NOW.toISOString() }
    const parse = (words: Record<string, unknown>): boolean => ProgressOpSchema.safeParse({ op: 'words', id: 'x', words }).success
    expect(parse({ 'wd.de.fahren.0000001': word })).toBe(true)
    expect(parse({ hund: word })).toBe(false)
    expect(parse({ 'wd.de.fahren.0000001': { ...word, meaning: 'x'.repeat(121) } })).toBe(false)
    expect(parse(Object.fromEntries(Array.from({ length: MAX_WORDS_PER_OP + 1 }, (_, i) => [`wd.de.w${i}.0000001`, word])))).toBe(false)
  })

  it('a word dated in the future by a phone is dated now by the hub', () => {
    const future = new Date(LATER.getTime() + 86_400_000 * 30).toISOString()
    const hub = applyOps(before(), [{ op: 'words', id: newId(), words: { 'wd.de.fahren.0000001': { ...FAHREN, at: future } } }], [], LATER)
    expect(hub.progress.words['wd.de.fahren.0000001']?.at).toBe(LATER.toISOString())
  })
})
