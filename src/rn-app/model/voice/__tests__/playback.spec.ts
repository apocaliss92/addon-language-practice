import { describe, expect, it } from 'vitest'
import { createPlayback, stopIfCurrent } from '../playback.js'

describe('what is playing', () => {
  it('is one thing at a time: a second start replaces the first', () => {
    const playback = createPlayback()
    playback.start('a')
    playback.start('b')
    expect(playback.current()).toBe('b')
  })
  it('an end that belongs to a replaced play changes nothing', () => {
    const playback = createPlayback()
    const first = playback.start('a')
    const second = playback.start('b')
    playback.end(first)
    expect(playback.current()).toBe('b')
    playback.end(second)
    expect(playback.current()).toBeNull()
  })
  it('a play with no button of its own still ends the one before it', () => {
    const playback = createPlayback()
    playback.start('a')
    playback.start(null)
    expect(playback.current()).toBeNull()
  })
  it('clear ends whatever plays, and a late end of it is ignored', () => {
    const playback = createPlayback()
    const ticket = playback.start('a')
    playback.clear()
    expect(playback.current()).toBeNull()
    playback.start('b')
    playback.end(ticket)
    expect(playback.current()).toBe('b')
  })
  it('tells its listeners only when what plays changes, until they leave', () => {
    const playback = createPlayback()
    let calls = 0
    const leave = playback.subscribe(() => calls++)
    const ticket = playback.start('a')
    playback.end(ticket)
    playback.end(ticket)
    playback.clear()
    expect(calls).toBe(2)
    leave()
    playback.start('b')
    expect(calls).toBe(2)
  })
})

describe('a button leaving the screen', () => {
  it('stops what it was reading, and leaves alone what another button reads or nothing at all', () => {
    const playback = createPlayback()
    const stops: string[] = []
    stopIfCurrent(playback, 'a', () => stops.push('idle'))
    playback.start('b')
    stopIfCurrent(playback, 'a', () => stops.push('other'))
    playback.start('a')
    stopIfCurrent(playback, 'a', () => stops.push('own'))
    expect(stops).toEqual(['own'])
  })
})
