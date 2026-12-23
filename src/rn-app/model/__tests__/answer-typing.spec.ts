import { describe, expect, it } from 'vitest'
import { selectionOf, startTyping, typingStep, type Typing, type TypingEvent } from '../answer-typing.js'

const run = (from: Typing, ...events: readonly TypingEvent[]): Typing => events.reduce(typingStep, from)
const tile = (letter: string): TypingEvent => ({ kind: 'tile', letter, tiles: 'exact' })
const special = (letter: string): TypingEvent => ({ kind: 'tile', letter, tiles: 'special' })
const at = (start: number, end = start): TypingEvent => ({ kind: 'selection', caret: { start, end } })

describe('a tile of the exact letters', () => {
  it('always writes at the end, wherever the field said the cursor is', () => {
    expect(run(startTyping('Bah'), tile('n')).text).toBe('Bahn')
    expect(run(startTyping('Bah'), at(1), tile('n')).text).toBe('Bahn')
  })

  it('never drives the cursor of the field', () => {
    expect(selectionOf(run(startTyping('Bah'), at(1), tile('n')))).toBeNull()
  })

  it('is deleted by the delete button, which takes the last letter wherever the cursor is', () => {
    expect(run(startTyping('Bahn'), at(1), { kind: 'erase' }).text).toBe('Bah')
    expect(run(startTyping(''), tile('B'), tile('a'), { kind: 'erase' }).text).toBe('B')
  })
})

describe('two taps before the screen is drawn again', () => {
  it('both write: the second starts from what the first wrote, not from the text on screen', () => {
    const typed = run(startTyping(''), tile('B'), tile('a'))
    expect(typed.text).toBe('Ba')
    // The screen catches up one write at a time: neither drawing takes a letter back.
    expect(run(typed, { kind: 'shown', text: 'B' }).text).toBe('Ba')
    expect(run(typed, { kind: 'shown', text: 'B' }, { kind: 'shown', text: 'Ba' }).text).toBe('Ba')
    expect(run(typed, { kind: 'shown', text: 'B' }, tile('h')).text).toBe('Bah')
  })

  it('a drawing that skips to the last write is still ours', () => {
    expect(run(startTyping(''), tile('B'), tile('a'), { kind: 'shown', text: 'Ba' }, { kind: 'shown', text: 'Ba' }).text).toBe('Ba')
  })

  it('a text set from outside replaces what was written, and the next letter follows it', () => {
    expect(run(startTyping(''), tile('B'), tile('a'), { kind: 'shown', text: '' }).text).toBe('')
    expect(run(startTyping('Ba'), { kind: 'shown', text: 'Zug' }, tile('s')).text).toBe('Zugs')
    expect(run(startTyping('mochte'), at(1), { kind: 'shown', text: 'x' }, special('ö')).text).toBe('xö')
  })
})

describe('a tile of the hidden letters, in a sentence', () => {
  it('writes where the cursor is: mochte becomes möchte', () => {
    const fixed = run(startTyping('Ich mchte'), at(5), special('ö'))
    expect(fixed.text).toBe('Ich möchte')
    expect(selectionOf(fixed)).toEqual({ start: 6, end: 6 })
  })

  it('writes over a selection', () => {
    expect(run(startTyping('Ich mochte'), at(5, 6), special('ö')).text).toBe('Ich möchte')
  })

  it('writes at the end while the field has not said where the cursor is', () => {
    expect(run(startTyping('Ich m'), special('ö')).text).toBe('Ich mö')
  })

  it('keeps the cursor after the letter, so the next tile follows it', () => {
    expect(run(startTyping('Gre'), at(2), special('ü'), special('ß')).text).toBe('Grüße')
  })

  it('drives the field for that one write, and lets go when the field reports a cursor', () => {
    const written = run(startTyping('Ich mchte'), at(5), special('ö'))
    expect(selectionOf(run(written, at(6)))).toBeNull()
    expect(selectionOf(run(written, at(2)))).toBeNull()
    expect(run(written, at(2), special('ä')).text).toBe('Icäh möchte')
  })

  it('is not moved back by a report from before the write that arrives late, once', () => {
    const written = run(startTyping('Ich mchte'), at(5), special('ö'))
    const late = run(written, at(5))
    expect(selectionOf(late)).toEqual({ start: 6, end: 6 })
    expect(run(late, special('ß')).text).toBe('Ich mößchte')
    // The same place reported again is the learner's own tap.
    expect(selectionOf(run(late, at(5)))).toBeNull()
    expect(run(late, at(5), special('ß')).text).toBe('Ich mßöchte')
  })
})

describe('the keyboard', () => {
  it('writes the text of the field, and the cursor follows what was typed until the field reports it', () => {
    expect(run(startTyping(''), { kind: 'typed', text: 'Ich m' }, special('ö')).text).toBe('Ich mö')
    expect(run(startTyping('Ich mchte'), at(5), { kind: 'typed', text: 'Ich moochte' }, special('ö')).text).toBe('Ich mooöchte')
    expect(run(startTyping('Ich moochte'), at(7), { kind: 'typed', text: 'Ich mochte' }, special('ö')).text).toBe('Ich moöchte')
  })

  it('takes the field back from a driven cursor', () => {
    expect(selectionOf(run(startTyping('Ich mchte'), at(5), special('ö'), { kind: 'typed', text: 'Ich möxchte' }))).toBeNull()
  })

  it('is one of our writes when it is drawn', () => {
    expect(run(startTyping(''), { kind: 'typed', text: 'a' }, { kind: 'typed', text: 'ab' }, { kind: 'shown', text: 'a' }).text).toBe('ab')
  })
})
