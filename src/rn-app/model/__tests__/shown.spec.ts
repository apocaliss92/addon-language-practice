import { describe, expect, it } from 'vitest'
import * as make from './make.js'
import { isShown } from '../shown.js'

const none = { speak: false, recognise: false }

describe('isShown', () => {
  it('hides every exercise that needs the phone to speak or to listen while neither is released', () => {
    expect(isShown(make.listening('l', 'Ciao', ['a', 'b'], 0), none)).toBe(false)
    expect(isShown(make.dictation('d', 'Ciao', ['Ciao']), none)).toBe(false)
    expect(isShown(make.pronunciation('p', 'Ciao', 'Hello'), none)).toBe(false)
  })
  it('shows what needs nothing but the screen', () => {
    expect(isShown(make.choice('c', 'x', ['a', 'b'], 0), none)).toBe(true)
    expect(isShown(make.fill('f', 'a ___', ['b']), none)).toBe(true)
    expect(isShown(make.reorder('r', 'x', ['b', 'a'], ['a', 'b']), none)).toBe(true)
  })
  it('shows listening and dictation when the phone speaks, pronunciation when it listens', () => {
    expect(isShown(make.listening('l', 'Ciao', ['a', 'b'], 0), { speak: true, recognise: false })).toBe(true)
    expect(isShown(make.pronunciation('p', 'Ciao', 'Hello'), { speak: true, recognise: false })).toBe(false)
    expect(isShown(make.pronunciation('p', 'Ciao', 'Hello'), { speak: false, recognise: true })).toBe(true)
  })
})
