import { describe, expect, it } from 'vitest'
import { MAX_REMOVED_WORDS, MAX_REVIEW_WORDS, boundWords, capWords, isLiveWord, liveWords, type StoredWord } from '../dictionary/review-words.js'
import { RATING } from '../fsrs.js'
import { layoutOf } from '../layout.js'
import { addDictionaryWord, addWords, dueWordIds, emptyProgress, isWordInReview, mergeProgress, removeDictionaryWord, reviewWord, type Progress } from '../progress.js'
import { ProgressOpSchema, applyOps, diffOps, type ProgressOp } from '../progress-ops.js'
import { readProgress } from '../progress-read.js'
import { coalesceOutbox } from '../sync.js'

const MAX_VALUE_BYTES = 256 * 1024
const T0 = new Date('2026-03-10T08:00:00.000Z')
const T1 = new Date('2026-03-10T09:00:00.000Z')
const T2 = new Date('2026-03-10T10:00:00.000Z')
const T3 = new Date('2026-03-10T11:00:00.000Z')
const ID = 'wd.de.fahren.0000001'
const CARD = `${ID}:recognise`
const FAHREN = { term: 'fahren', meaning: 'andare, guidare', pos: 'verb' } as const

let counter = 0
const newId = (): string => `rm${(counter += 1)}`

function added(progress: Progress, id: string, word: Parameters<typeof addDictionaryWord>[2], now: Date): Progress {
  const result = addDictionaryWord(progress, id, word, now)
  if (!result.ok) throw new Error(result.reason)
  return result.progress
}
const base = (): Progress => addWords(emptyProgress('it-de', T0), [{ id: 'hund:recognise' }], T0)

describe('a dictionary word taken out of review', () => {
  it('leaves a marker in place of the word, later than the addition, and keeps the card', () => {
    const before = reviewWord(added(base(), ID, FAHREN, T0), CARD, RATING.good, T0, 'UTC')
    const after = removeDictionaryWord(before, ID, T1)
    expect(after.words[ID]).toEqual({ removed: true, at: T1.toISOString() })
    expect(after.cards[CARD]).toEqual(before.cards[CARD])
    expect(liveWords(after.words)).toEqual({})
    expect(isWordInReview(after, ID, 'fahren')).toBe(false)
    expect(isWordInReview(before, ID, 'fahren')).toBe(true)
  })

  it('removing a word that is not in review changes nothing', () => {
    const p = base()
    expect(removeDictionaryWord(p, ID, T1)).toBe(p)
    const gone = removeDictionaryWord(added(p, ID, FAHREN, T0), ID, T1)
    expect(removeDictionaryWord(gone, ID, T2)).toBe(gone)
  })

  it('its card is hidden while the word is out, and comes back with its history when the word is added again', () => {
    const studied = reviewWord(added(base(), ID, FAHREN, T0), CARD, RATING.good, T0, 'UTC')
    const far = new Date('2027-01-01T00:00:00.000Z')
    expect(dueWordIds(studied, far)).toContain(CARD)
    const gone = removeDictionaryWord(studied, ID, T1)
    expect(dueWordIds(gone, far)).toEqual(['hund:recognise'])
    const back = added(gone, ID, { ...FAHREN, meaning: 'guidare' }, T2)
    expect(back.words[ID]).toEqual({ ...FAHREN, meaning: 'guidare', at: T2.toISOString() })
    expect(back.cards[CARD]).toEqual(studied.cards[CARD])
    expect(back.cards[CARD]?.reps).toBe(1)
    expect(dueWordIds(back, far)).toContain(CARD)
  })

  it('a slow clock cannot lose to the addition it saw: the marker is dated after it, and so is a re-addition after the marker', () => {
    const before = added(base(), ID, FAHREN, T2)
    // This phone's clock is two hours behind the one that added the word.
    const gone = removeDictionaryWord(before, ID, T0)
    expect(gone.words[ID]).toEqual({ removed: true, at: '2026-03-10T10:00:00.001Z' })
    expect(mergeProgress(before, gone).words[ID]).toEqual(gone.words[ID])
    expect(mergeProgress(gone, before).words[ID]).toEqual(gone.words[ID])
    const back = added(gone, ID, FAHREN, T0)
    expect(back.words[ID]).toEqual({ ...FAHREN, at: '2026-03-10T10:00:00.002Z' })
    expect(mergeProgress(back, gone).words[ID]).toEqual(back.words[ID])
  })

  it('a date that cannot be read does not stop a removal', () => {
    const odd: Progress = { ...base(), words: { [ID]: { ...FAHREN, at: 'zzzz' } } }
    expect(removeDictionaryWord(odd, ID, T1).words[ID]).toEqual({ removed: true, at: T1.toISOString() })
  })

  it('two devices, operations arriving out of order: the hub ends the same whichever comes first', () => {
    const start = base()
    const a1 = added(start, ID, FAHREN, T0)
    const b1 = removeDictionaryWord(a1, ID, T1)
    const a2 = added(b1, ID, FAHREN, T2)
    const b2 = removeDictionaryWord(a2, ID, T3)
    const steps: ProgressOp[][] = [diffOps(start, a1, newId), diffOps(a1, b1, newId), diffOps(b1, a2, newId), diffOps(a2, b2, newId)]
    const orders = [[0, 1, 2, 3], [3, 2, 1, 0], [1, 0, 3, 2], [2, 3, 0, 1], [3, 0, 2, 1]]
    for (const order of orders) {
      let hub = start
      let ids: readonly string[] = []
      for (const index of order) {
        const applied = applyOps(hub, steps[index] ?? [], ids, new Date('2026-03-11T00:00:00.000Z'))
        hub = applied.progress
        ids = applied.appliedIds
      }
      expect(hub.words).toEqual({ [ID]: { removed: true, at: T3.toISOString() } })
      expect(hub.cards[CARD]).toBeDefined()
    }
    // Only the first three, in any order: the word is in review.
    for (const order of [[0, 1, 2], [2, 1, 0], [1, 2, 0]]) {
      let hub = start
      for (const index of order) hub = applyOps(hub, steps[index] ?? [], [], new Date('2026-03-11T00:00:00.000Z')).progress
      expect(hub.words[ID]).toEqual({ ...FAHREN, at: T2.toISOString() })
    }
  })

  it('the marker travels as a words operation the hub accepts, keeps as a marker, and survives the squeezed queue and a stored round trip', () => {
    const live = added(base(), ID, FAHREN, T0)
    const gone = removeDictionaryWord(live, ID, T1)
    const ops = diffOps(live, gone, newId)
    expect(ops).toEqual([{ op: 'words', id: expect.any(String), words: { [ID]: { removed: true, at: T1.toISOString() } } }])
    // A marker that still carries the texts of the word is a marker, never an addition dated later.
    const parsed = ProgressOpSchema.parse({ op: 'words', id: 'x', words: { [ID]: { ...FAHREN, removed: true, at: T1.toISOString() } } })
    expect(parsed).toEqual({ op: 'words', id: 'x', words: { [ID]: { removed: true, at: T1.toISOString() } } })
    expect(ProgressOpSchema.safeParse({ op: 'words', id: 'x', words: { [ID]: { removed: false, at: T1.toISOString() } } }).success).toBe(false)
    const squeezed = coalesceOutbox([...diffOps(base(), live, newId), ...ops], newId).filter((op) => op.op === 'words')
    expect(squeezed).toEqual([{ op: 'words', id: expect.any(String), words: { [ID]: { removed: true, at: T1.toISOString() } } }])
    const text = layoutOf(gone).words ?? ''
    const read = readProgress({ ...JSON.parse(layoutOf(gone).head), words: JSON.parse(text) }, 'it-de', T1)
    expect(read?.progress.words).toEqual(gone.words)
    expect(read?.dropped).toEqual([])
  })

  it('a marker dated in the future by a phone is dated now by the hub', () => {
    const hub = applyOps(added(base(), ID, FAHREN, T0), [{ op: 'words', id: newId(), words: { [ID]: { removed: true, at: '2030-01-01T00:00:00.000Z' } } }], [], T1)
    expect(hub.progress.words[ID]).toEqual({ removed: true, at: T1.toISOString() })
  })
})

describe('the bound of the list', () => {
  const live = (i: number): StoredWord => ({ term: 'Wort', meaning: 'parola', at: new Date(T0.getTime() + i * 1000).toISOString() })
  const full = (): Progress => {
    let p = base()
    for (let i = 0; i < MAX_REVIEW_WORDS; i += 1) p = added(p, `wd.de.wort${i}.0000001`, { term: 'Wort', meaning: 'parola' }, T0)
    return p
  }

  it('counts the words in review, not the markers: a full list has room again after a removal', () => {
    const p = full()
    expect(addDictionaryWord(p, ID, FAHREN, T1)).toEqual({ ok: false, reason: 'full' })
    const freed = removeDictionaryWord(p, 'wd.de.wort7.0000001', T1)
    const again = addDictionaryWord(freed, ID, FAHREN, T2)
    expect(again.ok).toBe(true)
    expect(Object.keys(liveWords(again.ok ? again.progress.words : {}))).toHaveLength(MAX_REVIEW_WORDS)
    // A word already in review is still "added" on a full list.
    expect(addDictionaryWord(p, 'wd.de.wort7.0000001', { term: 'Wort', meaning: 'parola' }, T1)).toEqual({ ok: true, progress: p })
  })

  it('keeps the newest words and the newest markers, each under its own bound, the same on every copy', () => {
    const words: Record<string, StoredWord> = {}
    for (let i = 0; i < MAX_REVIEW_WORDS + 2; i += 1) words[`wd.de.wort${i}.0000001`] = live(i)
    for (let i = 0; i < MAX_REMOVED_WORDS + 3; i += 1) words[`wd.de.weg${i}.0000001`] = { removed: true, at: new Date(T0.getTime() + i * 1000).toISOString() }
    const cut = capWords(words)
    const kept = Object.values(cut)
    expect(kept.filter(isLiveWord)).toHaveLength(MAX_REVIEW_WORDS)
    expect(kept.filter((word) => !isLiveWord(word))).toHaveLength(MAX_REMOVED_WORDS)
    expect(cut).not.toHaveProperty('wd.de.wort1.0000001')
    expect(cut).toHaveProperty('wd.de.wort2.0000001')
    expect(cut).not.toHaveProperty('wd.de.weg2.0000001')
    expect(cut).toHaveProperty('wd.de.weg3.0000001')
    expect(capWords(Object.fromEntries(Object.entries(words).toReversed()))).toEqual(cut)
  })

  it('a full list of the longest words and every marker stays under the size one stored value may have', () => {
    const words: Record<string, StoredWord> = {}
    const id = (i: number, tail: string): string => `wd.de.${'w'.repeat(56)}${String(i).padStart(4, '0')}.${tail}`
    for (let i = 0; i < MAX_REVIEW_WORDS; i += 1) words[id(i, 'zzzzzzz')] = { term: 'ß'.repeat(80), meaning: 'è'.repeat(120), pos: 'interjection', gender: 'masculine', at: T0.toISOString() }
    for (let i = 0; i < MAX_REMOVED_WORDS; i += 1) words[id(i, 'yyyyyyy')] = { removed: true, at: T0.toISOString() }
    expect(Object.keys(capWords(words))).toHaveLength(MAX_REVIEW_WORDS + MAX_REMOVED_WORDS)
    const text = layoutOf({ ...base(), words }).words ?? ''
    expect(Buffer.byteLength(text, 'utf8')).toBeLessThanOrEqual(MAX_VALUE_BYTES)
  })

  describe('the markers have their bound where the removal is made, and the card of a cut marker goes', () => {
    const idOf = (i: number): string => `wd.de.weg${i}.0000001`
    const at = (i: number): Date => new Date(T0.getTime() + i * 60_000)
    /** `count` words added and taken out one after the other on one phone, never synced. */
    const removedOnOnePhone = (count: number): Progress => {
      let p = base()
      for (let i = 0; i < count; i += 1) p = removeDictionaryWord(added(p, idOf(i), { term: `Weg ${i}`, meaning: 'via' }, at(i)), idOf(i), at(i))
      return p
    }

    it('one phone that takes out more words than the bound holds the newest markers and their cards only', () => {
      const p = removedOnOnePhone(MAX_REMOVED_WORDS + 30)
      expect(Object.keys(p.words)).toHaveLength(MAX_REMOVED_WORDS)
      expect(p.words).not.toHaveProperty(idOf(29))
      expect(p.words).toHaveProperty(idOf(30))
      expect(p.cards).not.toHaveProperty(`${idOf(29)}:recognise`)
      expect(p.cards).toHaveProperty(`${idOf(30)}:recognise`)
      // The cards of our own items are nobody's marker.
      expect(p.cards).toHaveProperty('hund:recognise')
      expect(Object.keys(p.cards)).toHaveLength(MAX_REMOVED_WORDS + 1)
    })

    it('a merge that cuts a marker drops its card on whichever copy held it', () => {
      const a = removedOnOnePhone(MAX_REMOVED_WORDS)
      const b = removeDictionaryWord(added(a, ID, FAHREN, at(500)), ID, at(500))
      // `a` still holds the oldest marker and its card; `b` has cut both.
      expect(a.cards).toHaveProperty(`${idOf(0)}:recognise`)
      for (const merged of [mergeProgress(a, b), mergeProgress(b, a)]) {
        expect(merged.words).not.toHaveProperty(idOf(0))
        expect(merged.cards).not.toHaveProperty(`${idOf(0)}:recognise`)
        expect(merged.cards).toHaveProperty(CARD)
        expect(Object.keys(merged.words)).toHaveLength(MAX_REMOVED_WORDS)
      }
    })

    it('the card of a word in review that the bound cut stays: another copy may still hold the word', () => {
      const words: Record<string, StoredWord> = {}
      for (let i = 0; i < MAX_REVIEW_WORDS + 1; i += 1) words[`wd.de.wort${i}.0000001`] = live(i)
      const cards = { 'wd.de.wort0.0000001:recognise': 1, 'wd.de.wort1.0000001:recognise': 2 }
      const bounded = boundWords(words, cards)
      expect(bounded.words).not.toHaveProperty('wd.de.wort0.0000001')
      expect(bounded.cards).toEqual(cards)
    })

    it('the hub drops the card when an operation pushes a marker out', () => {
      const held = removedOnOnePhone(MAX_REMOVED_WORDS)
      const op: ProgressOp = { op: 'words', id: newId(), words: { [ID]: { removed: true, at: at(500).toISOString() } } }
      const after = applyOps(held, [op], [], at(600)).progress
      expect(after.words).not.toHaveProperty(idOf(0))
      expect(after.cards).not.toHaveProperty(`${idOf(0)}:recognise`)
      expect(after.cards).toHaveProperty(`${idOf(1)}:recognise`)
    })
  })
})
