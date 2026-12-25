import { describe, expect, it } from 'vitest'
import { PairOwners } from '../pair-owners.js'

describe('who writes a pair on the phone', () => {
  it('a new writer waits for what the one before had queued, which then owns the pair no more', async () => {
    const owners = new PairOwners()
    const log: string[] = []
    let written = (): void => undefined
    const first = { idle: () => new Promise<void>((resolve) => (written = resolve)) }
    const second = { idle: async () => undefined }
    await owners.claim('en-it', first)
    expect(owners.owns('en-it', first)).toBe(true)
    const claimed = owners.claim('en-it', second).then(() => log.push('claimed'))
    expect(owners.owns('en-it', first)).toBe(false)
    await Promise.resolve()
    log.push('written')
    written()
    await claimed
    expect(log).toEqual(['written', 'claimed'])
  })

  it('does not wait for itself, nor for the writer of another pair', async () => {
    const owners = new PairOwners()
    const never = { idle: () => new Promise<void>(() => undefined) }
    const other = { idle: async () => undefined }
    await owners.claim('it-de', never)
    await owners.claim('it-de', never)
    await owners.claim('en-it', other)
    expect([owners.owns('it-de', never), owners.owns('en-it', other)]).toEqual([true, true])
  })
})
