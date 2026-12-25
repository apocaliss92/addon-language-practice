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

  it('three writers in a row: the third waits for the first too, though the second has nothing queued', async () => {
    const owners = new PairOwners()
    let written = (): void => undefined
    const first = { idle: () => new Promise<void>((resolve) => (written = resolve)) }
    const second = { idle: async () => undefined }
    const third = { idle: async () => undefined }
    const log: string[] = []
    await owners.claim('en-it', first)
    void owners.claim('en-it', second).then(() => log.push('second'))
    const last = owners.claim('en-it', third).then(() => log.push('third'))
    await new Promise((resolve) => setImmediate(resolve))
    expect(log).toEqual([])
    written()
    await last
    expect(log).toEqual(['second', 'third'])
  })

  it('does not wait for the writer of another pair', async () => {
    const owners = new PairOwners()
    const never = { idle: () => new Promise<void>(() => undefined) }
    const other = { idle: async () => undefined }
    await owners.claim('it-de', never)
    await owners.claim('en-it', other)
    expect([owners.owns('it-de', never), owners.owns('en-it', other)]).toEqual([true, true])
  })

  it('a pair is put away only when nobody has it on screen, and any later claim changes its turn', async () => {
    const owners = new PairOwners()
    const review = { idle: async () => undefined }
    const app = { idle: async () => undefined }
    await owners.claim('en-it', review)
    expect(await owners.claimIfFree('en-it', app)).toBeNull()
    expect(owners.owns('en-it', review)).toBe(true)
    owners.release('en-it', review)
    const turn = await owners.claimIfFree('en-it', app)
    expect(turn).toBe(owners.turnOf('en-it'))
    await owners.claim('en-it', review)
    expect(owners.turnOf('en-it')).not.toBe(turn)
  })
})
