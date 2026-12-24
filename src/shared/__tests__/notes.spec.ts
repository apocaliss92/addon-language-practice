import { describe, expect, it } from 'vitest'
import { withHubDates } from '../dated-ops.js'
import { applyIdMap, applyIdMapToOps } from '../id-maps.js'
import { assemble, headOf, keysOf, layoutOf, textsOf, valuesToWrite } from '../layout.js'
import { MAX_NOTE_LENGTH, MAX_NOTES, MAX_REMOVED_NOTES, NoteSchema, cleanNote, mergeNotes, noteOf, withNote, type Note } from '../notes.js'
import { MAX_NOTES_PER_OP, OP_KINDS, ProgressOpSchema, ackOf, applyOps, diffOps, type Ack, type ProgressOp } from '../progress-ops.js'
import { addWords, emptyProgress, mergeProgress, writeNote, type Progress } from '../progress.js'
import { applyLocalChange, runSync, type SyncPort, type SyncState } from '../sync.js'

const NOW = new Date('2026-03-10T08:00:00.000Z')
const LATER = new Date('2026-03-11T08:00:00.000Z')
const AHEAD = new Date('2026-04-01T08:00:00.000Z')
let counter = 0
const newId = (): string => `op${(counter += 1)}`
const start = (): Progress => addWords(emptyProgress('it-de', NOW), [{ id: 'hund:recognise' }], NOW)

function noted(progress: Progress, id: string, text: string, now = NOW): Progress {
  const next = writeNote(progress, id, text, now)
  if (next === null) throw new Error('full')
  return next
}

/** A hub that answers as the real one does, over one document. */
function hub(initial: Progress | null, now: () => Date): SyncPort & { doc: () => Progress } {
  let doc = initial ?? emptyProgress('it-de', NOW)
  let applied: readonly string[] = []
  return {
    doc: () => doc,
    fetch: async (_pair, rev) => (rev === doc.rev ? { notModified: true, progress: null, takes: OP_KINDS } : { notModified: false, progress: doc, takes: OP_KINDS }),
    send: async (_pair, ops): Promise<Ack> => {
      const result = applyOps(doc, ops.map((op) => ProgressOpSchema.parse(op)), applied, now())
      doc = result.progress
      applied = result.appliedIds
      return ackOf(doc, result.applied, ops)
    },
  }
}
const phone = (progress: Progress): SyncState => ({ progress, outbox: [] })

describe('a note on a card', () => {
  it('is cleaned of what a card cannot show, and cut at its length without splitting a character', () => {
    expect(cleanNote('  come\u0007 «hound»\r\n\n\n\nin inglese ')).toBe('come  «hound»\n\nin inglese')
    expect(cleanNote('a'.repeat(300))).toHaveLength(MAX_NOTE_LENGTH)
    expect(cleanNote(`${'a'.repeat(MAX_NOTE_LENGTH - 1)}😀`)).toBe('a'.repeat(MAX_NOTE_LENGTH - 1))
  })

  it('the hub refuses one that is too long or not clean', () => {
    const at = NOW.toISOString()
    expect(NoteSchema.safeParse({ text: 'come hound', at }).success).toBe(true)
    expect(NoteSchema.safeParse({ text: 'a'.repeat(MAX_NOTE_LENGTH + 1), at }).success).toBe(false)
    expect(NoteSchema.safeParse({ text: 'a\u0000b', at }).success).toBe(false)
    const many = Object.fromEntries(Array.from({ length: MAX_NOTES_PER_OP + 1 }, (_, i) => [`w${i}`, { text: 'x', at }]))
    expect(ProgressOpSchema.safeParse({ op: 'notes', id: 'a', notes: many }).success).toBe(false)
  })

  it('is written, changed and taken away; saying the same again changes nothing', () => {
    const once = noted(start(), 'hund', ' come hound ')
    expect(noteOf(once.notes, 'hund')).toBe('come hound')
    expect(writeNote(once, 'hund', 'come hound', LATER)).toBe(once)
    const gone = noted(once, 'hund', '  ')
    expect(noteOf(gone.notes, 'hund')).toBeNull()
    expect(gone.notes['hund']?.at).toBe('2026-03-10T08:00:00.001Z')
    expect(writeNote(start(), 'hund', '', NOW)?.notes).toEqual({})
  })

  it('has a bound: a new one is refused when it is reached, a change to an old one is not', () => {
    const at = NOW.toISOString()
    const full: Record<string, Note> = Object.fromEntries(Array.from({ length: MAX_NOTES }, (_, i) => [`w${i}`, { text: 'x', at }]))
    expect(withNote(full, 'hund', 'nuova', LATER)).toBeNull()
    expect(withNote(full, 'w1', 'altra', LATER)?.['w1']?.text).toBe('altra')
  })

  it('the longest list fits the one stored value it is in', () => {
    const entry = (i: number, text: string): readonly [string, Note] => [`${'w'.repeat(95)}${String(i).padStart(5, '0')}`, { text, at: NOW.toISOString() }]
    const notes = Object.fromEntries([...Array.from({ length: MAX_NOTES }, (_, i) => entry(i, '語'.repeat(MAX_NOTE_LENGTH))), ...Array.from({ length: MAX_REMOVED_NOTES }, (_, i) => entry(i + 1000, ''))])
    expect(new TextEncoder().encode(layoutOf({ ...start(), notes }).notes ?? '').length).toBeLessThan(256 * 1024)
  })
})

describe('where a note is kept', () => {
  it('has a stored value of its own, and is read back', () => {
    const progress = noted(start(), 'hund', 'come hound')
    const keys = keysOf('it-de')
    expect([...valuesToWrite(start(), progress).keys()].filter((key) => key !== keys.head)).toEqual([keys.notes])
    expect(keys.all()).toContain(keys.notes)
    expect(headOf(progress)).not.toContain('hound')
    const layout = layoutOf(progress)
    const read = assemble('it-de', { ...textsOf(layout), lessons: [], mistakes: null, words: null }, NOW, 'UTC')
    expect(read?.dropped).toEqual([])
    expect(read?.progress.notes).toEqual(progress.notes)
  })

  it('a document written before notes existed has none, and an entry that cannot be read leaves the others', () => {
    const { head } = layoutOf(start())
    expect(assemble('it-de', { head, cards: [], lessons: [], mistakes: null, words: null, notes: null, stories: null }, NOW)?.progress.notes).toEqual({})
    const read = assemble('it-de', { head, cards: [], lessons: [], mistakes: null, words: null, notes: JSON.stringify({ hund: { text: 'come hound', at: 'x' }, katze: { text: 7 } }), stories: null }, NOW, 'UTC')
    expect(Object.keys(read?.progress.notes ?? {})).toEqual(['hund'])
    expect(read?.dropped).toEqual([{ part: 'notes', count: 1 }])
  })

  it('follows its word to the id a newer content gives it, in the document and in the queue', () => {
    const map = { schemaVersion: 2 as const, pair: 'it-de', words: {}, lessons: {}, exercises: {}, renames: { hund: 'hunde' } }
    const progress = noted(start(), 'hund', 'come hound')
    expect(Object.keys(applyIdMap(progress, map).notes)).toEqual(['hunde'])
    const [op] = applyIdMapToOps(diffOps(start(), progress, newId), map)
    expect(op?.op === 'notes' ? Object.keys(op.notes) : []).toEqual(['hunde'])
  })
})

describe('a note between phones', () => {
  it('reaches the hub and another phone', async () => {
    const server = hub(null, () => NOW)
    const first = await runSync(applyLocalChange(phone(start()), noted(start(), 'hund', 'come hound'), newId), server, newId, NOW)
    expect(first).toMatchObject({ error: null, rejected: 0 })
    expect(noteOf(server.doc().notes, 'hund')).toBe('come hound')
    const second = await runSync(phone(start()), server, newId, LATER)
    expect(noteOf(second.state.progress.notes, 'hund')).toBe('come hound')
  })

  it('the hub keeps the later of two, also when the older one arrives last', () => {
    const later = noted(start(), 'hund', 'seconda', LATER)
    const older: ProgressOp = { op: 'notes', id: newId(), notes: { hund: { text: 'prima', at: NOW.toISOString() } } }
    const after = applyOps(later, [older], [], AHEAD).progress
    expect(after.notes['hund']).toEqual(later.notes['hund'])
    const removed = noted(later, 'hund', '', AHEAD)
    expect(noteOf(applyOps(removed, [older], [], AHEAD).progress.notes, 'hund')).toBeNull()
  })

  it('the answer of the hub does not replace a note whose later change is still waiting to be sent', () => {
    const held = noted(start(), 'hund', 'seconda', LATER)
    const waiting: ProgressOp = { op: 'notes', id: newId(), notes: held.notes }
    const ack: Ack = { ...ackOf(held, 1), notes: { hund: { text: 'prima', at: NOW.toISOString() } } }
    expect(withHubDates(held, ack, [waiting]).notes['hund']?.text).toBe('seconda')
    expect(withHubDates(held, ack, []).notes['hund']?.text).toBe('prima')
  })

  it('one taken away is not brought back by a copy that still holds it', () => {
    const held = noted(start(), 'hund', 'come hound')
    const gone = noted(held, 'hund', '', LATER)
    expect(noteOf(mergeProgress(held, gone).notes, 'hund')).toBeNull()
    expect(mergeNotes(held.notes, gone.notes)).toEqual(mergeNotes(gone.notes, held.notes))
  })

  it('takes the hub date: a phone whose clock is ahead does not undo what another one writes after it', async () => {
    let clock = NOW
    const server = hub(null, () => clock)
    const ahead = await runSync(applyLocalChange(phone(start()), noted(start(), 'hund', 'prima', AHEAD), newId), server, newId, AHEAD)
    expect(ahead.state.progress.notes['hund']?.at).toBe(NOW.toISOString())
    clock = LATER
    const other = await runSync(phone(start()), server, newId, LATER)
    await runSync(applyLocalChange(other.state, noted(other.state.progress, 'hund', 'seconda', LATER), newId), server, newId, LATER)
    const back = await runSync(ahead.state, server, newId, AHEAD)
    expect(noteOf(back.state.progress.notes, 'hund')).toBe('seconda')
  })

  it('waits in the queue as one operation, the last text', () => {
    const one = applyLocalChange(phone(start()), noted(start(), 'hund', 'prima'), newId)
    const two = applyLocalChange(one, noted(one.progress, 'hund', 'seconda', LATER), newId)
    const notes = two.outbox.filter((op): op is Extract<ProgressOp, { op: 'notes' }> => op.op === 'notes')
    expect(notes).toHaveLength(1)
    expect(notes[0]?.notes['hund']?.text).toBe('seconda')
  })
})
