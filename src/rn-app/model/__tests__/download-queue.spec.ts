import { describe, expect, it } from 'vitest'
import { INITIAL, queueStep, startable, wantsFile } from '../download-queue.js'

describe('the download queue', () => {
  it('a file that is kept is not asked for again; one that is absent, damaged or unread is', () => {
    expect(wantsFile('kept')).toBe(false)
    expect(wantsFile('absent')).toBe(true)
    expect(wantsFile('unknown')).toBe(true)
  })

  it('queues what is wanted once, never what is on the phone', () => {
    const s = queueStep(INITIAL, { kind: 'enqueue', hashes: ['a', 'b', 'a', 'k'], statuses: new Map([['k', 'kept'], ['a', 'absent'], ['b', 'unknown']]) })
    expect(s.queue).toEqual(['a', 'b'])
    expect(queueStep(s, { kind: 'enqueue', hashes: ['a'], statuses: new Map() }).queue).toEqual(['a', 'b'])
  })

  it('starts one at a time, and only on Wi-Fi or a cable', () => {
    const s = queueStep(INITIAL, { kind: 'enqueue', hashes: ['a', 'b'], statuses: new Map() })
    expect(startable(s, 'cellular')).toBeNull()
    expect(startable(s, 'wifi')).toBe('a')
    const running = queueStep(s, { kind: 'start', hash: 'a' })
    expect(startable(running, 'wifi')).toBeNull()
    const done = queueStep(running, { kind: 'finish', hash: 'a' })
    expect(done.queue).toEqual(['b'])
    expect(startable(done, 'wifi')).toBe('b')
  })

  it('cancelling the running unit discards its result; asking for it again before it ends keeps the second request', () => {
    let s = queueStep(INITIAL, { kind: 'enqueue', hashes: ['a'], statuses: new Map() })
    s = queueStep(s, { kind: 'start', hash: 'a' })
    s = queueStep(s, { kind: 'cancel', hash: 'a' })
    expect(s.queue).toEqual([])
    const asked = queueStep(s, { kind: 'enqueue', hashes: ['a'], statuses: new Map() })
    expect(asked.queue).toEqual(['a'])
    const ended = queueStep(asked, { kind: 'finish', hash: 'a' })
    expect(ended.keep).toBe(true)
    expect(ended.queue).toEqual([])
    // without the second request the result is dropped
    const dropped = queueStep(s, { kind: 'finish', hash: 'a' })
    expect(dropped.keep).toBe(false)
  })
})
