/**
 * The notes a learner writes on the cards of words that will not stick: per item id (one of ours or a
 * dictionary word's), a short text. They are kept with the progress as a stored value of their own, like the
 * dictionary words, and follow the same rules (`dictionary/review-words.ts`): the later `at` wins a merge as a
 * whole, a change is dated after the one it replaces, and the phone takes the hub's date from the answer.
 *
 * A note taken away leaves an entry with no text, so a copy that still holds the note cannot bring it back.
 */
import { z } from 'zod'

export const MAX_NOTE_LENGTH = 200
/** Notes at most. With the longest id and text one is about 760 bytes: the value stays under the 256 KB one stored value may have. */
export const MAX_NOTES = 300
/** Entries of notes taken away kept at most. */
export const MAX_REMOVED_NOTES = 100

/** Control characters say nothing on a card; a new line does. */
const CONTROL = /[\p{Cc}\p{Zl}\p{Zp}]/gu

/** What is kept of what was typed: no control characters, no spaces around, no more than two new lines in a row, at most the length. */
export function cleanNote(typed: string): string {
  const text = typed.replace(/\r\n?/g, '\n').replace(CONTROL, (c) => (c === '\n' ? c : ' ')).replace(/\n{3,}/g, '\n\n').trim()
  if (text.length <= MAX_NOTE_LENGTH) return text
  // Never half of a character written as two units (an emoji).
  return text.slice(0, MAX_NOTE_LENGTH).replace(/[\uD800-\uDBFF]$/, '').trimEnd()
}

export const NoteSchema = z.object({
  /** Empty when the note was taken away. */
  text: z.string().max(MAX_NOTE_LENGTH).refine((text) => cleanNote(text) === text, 'not a clean note'),
  /** When it was written or taken away. */
  at: z.string().min(1).max(40),
})
export type Note = z.infer<typeof NoteSchema>
export type Notes = Readonly<Record<string, Note>>

/** The later one wins as a whole; two of the same instant keep the one whose text sorts first, so every copy picks the same. */
export function mergeNote(a: Note, b: Note): Note {
  if (a.at !== b.at) return a.at > b.at ? a : b
  return a.text <= b.text ? a : b
}

/** Both lists under their bounds: of each the oldest go first, then by id, so every copy cuts the same way. */
export function capNotes(notes: Notes): Notes {
  const entries = Object.entries(notes)
  const written = entries.filter(([, note]) => note.text !== '')
  if (written.length <= MAX_NOTES && entries.length - written.length <= MAX_REMOVED_NOTES) return notes
  const newest = (group: readonly (readonly [string, Note])[], max: number): (readonly [string, Note])[] =>
    group.toSorted(([ia, a], [ib, b]) => (a.at !== b.at ? (a.at > b.at ? -1 : 1) : ia < ib ? -1 : 1)).slice(0, max)
  const kept = [...newest(written, MAX_NOTES), ...newest(entries.filter(([, note]) => note.text === ''), MAX_REMOVED_NOTES)]
  return Object.fromEntries(kept.toSorted(([a], [b]) => (a < b ? -1 : 1)))
}

export function mergeNotes(a: Notes, b: Notes): Notes {
  const out: Record<string, Note> = { ...a }
  for (const [id, note] of Object.entries(b)) {
    const have = out[id]
    out[id] = have === undefined ? note : mergeNote(have, note)
  }
  return capNotes(out)
}

/** The note of an item, or null when there is none. */
export function noteOf(notes: Notes, itemId: string): string | null {
  const text = notes[itemId]?.text ?? ''
  return text === '' ? null : text
}

/** The notes with this one written, or taken away when nothing is left of the text; null when there is no room for a new one. */
export function withNote(notes: Notes, itemId: string, typed: string, now: Date): Notes | null {
  const text = cleanNote(typed)
  const have = notes[itemId]
  if ((have?.text ?? '') === text) return notes
  if (text !== '' && noteOf(notes, itemId) === null && Object.values(notes).filter((note) => note.text !== '').length >= MAX_NOTES) return null
  const before = have === undefined ? Number.NaN : Date.parse(have.at)
  const at = new Date(Number.isNaN(before) ? now.getTime() : Math.max(now.getTime(), before + 1)).toISOString()
  return capNotes({ ...notes, [itemId]: { text, at } })
}

/** The notes under the ids of a newer content version; two that become one keep the later. */
export function renamedNotes(notes: Notes, idOf: (id: string) => string): Notes {
  const entries = Object.entries(notes)
  if (entries.every(([id]) => idOf(id) === id)) return notes
  return entries.reduce<Notes>((out, [id, note]) => mergeNotes(out, { [idOf(id)]: note }), {})
}
