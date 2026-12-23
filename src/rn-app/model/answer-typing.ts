import { dropLastLetter, insertLetter, type Caret, type LetterKind } from './answer-letters.js'

/** A cursor the field is driven to after a tile wrote in the middle of the text. */
interface Pin {
  readonly at: number
  /** Where the cursor was before the write: the field may still report it once, late. */
  readonly stale: Caret | null
}

/**
 * The typed answer as the tiles and the keyboard write it. It is ahead of the screen: a tile writes from
 * `text`, never from the text last drawn, so two taps before a drawing both count.
 */
export interface Typing {
  readonly text: string
  /** Where the next hidden letter is written. Always a place in `text`: the end until the field says otherwise. */
  readonly caret: Caret
  readonly pin: Pin | null
  /** Texts handed to the screen and not drawn yet, oldest first. */
  readonly sent: readonly string[]
}

export type TypingEvent =
  /** A tile was tapped. An exact letter goes to the end; a hidden letter goes where the cursor is. */
  | { readonly kind: 'tile'; readonly letter: string; readonly tiles: LetterKind }
  /** The delete button: the last letter, wherever the cursor is, as the exact tiles write only at the end. */
  | { readonly kind: 'erase' }
  /** The field changed its text (the keyboard, a paste, an autocorrection). */
  | { readonly kind: 'typed'; readonly text: string }
  /** The field reported its cursor. */
  | { readonly kind: 'selection'; readonly caret: Caret }
  /** The screen was drawn with this text. */
  | { readonly kind: 'shown'; readonly text: string }

const endOf = (text: string): Caret => ({ start: text.length, end: text.length })
const sameCaret = (a: Caret, b: Caret): boolean => a.start === b.start && a.end === b.end

export function startTyping(text: string): Typing {
  return { text, caret: endOf(text), pin: null, sent: [] }
}

/** The cursor the field must be given now, or null to leave the field its own. */
export function selectionOf(typing: Typing): Caret | null {
  return typing.pin === null ? null : { start: typing.pin.at, end: typing.pin.at }
}

function written(typing: Typing, text: string, caret: Caret, pin: Pin | null): Typing {
  return { text, caret, pin, sent: text === typing.text ? typing.sent : [...typing.sent, text] }
}

export function typingStep(typing: Typing, event: TypingEvent): Typing {
  switch (event.kind) {
    case 'tile': {
      if (event.tiles === 'exact') {
        const text = `${typing.text}${event.letter}`
        return written(typing, text, endOf(text), null)
      }
      const { text, caret } = insertLetter(typing.text, event.letter, typing.caret)
      const after = { start: caret, end: caret }
      return written(typing, text, after, { at: caret, stale: sameCaret(typing.caret, after) ? null : typing.caret })
    }
    case 'erase': {
      const text = dropLastLetter(typing.text)
      return written(typing, text, endOf(text), null)
    }
    case 'typed': {
      // The field reports its cursor after its text: until then the cursor moved by what was typed or deleted before it.
      const at = Math.min(Math.max(typing.caret.end + event.text.length - typing.text.length, 0), event.text.length)
      return written(typing, event.text, { start: at, end: at }, null)
    }
    case 'selection': {
      // A report sent before the write and delivered after it is not where the cursor is: skipped, once.
      if (typing.pin !== null && typing.pin.stale !== null && sameCaret(event.caret, typing.pin.stale)) return { ...typing, pin: { at: typing.pin.at, stale: null } }
      return { ...typing, caret: event.caret, pin: null }
    }
    case 'shown': {
      const drawn = typing.sent.lastIndexOf(event.text)
      if (drawn !== -1) return { ...typing, sent: typing.sent.slice(drawn + 1) }
      // Not a text written here: it was set from outside, and the next letter follows it.
      return event.text === typing.text ? typing : startTyping(event.text)
    }
  }
}
