import { afterEach, describe, expect, it } from 'vitest'
import { MAX_DAILY_BLOCKS, completeDailyBlocks, emptyProgress, mergeProgress, observeDailyCuts, type Progress } from '../progress.js'

const NOW = new Date('2030-03-10T12:00:00Z')
const DAY = '2030-03-10'
const ids = (prefix: string, count: number, from = 0): string[] => Array.from({ length: count }, (_, i) => `${prefix}/id-${String(from + i).padStart(3, '0')}`)
const phone = (blocks: readonly string[]): Progress => completeDailyBlocks(emptyProgress('it-de', NOW), DAY, blocks, NOW)

const cuts: { day: string; cut: readonly string[] }[] = []
let stop = (): void => undefined
afterEach(() => {
  stop()
  cuts.length = 0
})
const watch = (): void => {
  stop = observeDailyCuts((day, cut) => cuts.push({ day, cut }))
}

describe('the daily cap', () => {
  it('keeps every wrong answer when two phones merged past the cap, and cuts cards and right answers first', () => {
    watch()
    const a = phone([...ids('w3', 20), ...ids('r3', 20, 0)])
    const b = phone([...ids('c', 20, 0), ...ids('r3', 20, 20)])
    const merged = mergeProgress(a, b).daily[DAY] ?? []
    expect(merged).toHaveLength(MAX_DAILY_BLOCKS)
    for (const wrong of ids('w3', 20)) expect(merged).toContain(wrong)
    expect(merged.filter((x) => x.startsWith('c/'))).toHaveLength(0)
    expect(merged).toEqual([...merged].toSorted())
  })

  it('says what a cut removed, and says nothing when nothing was cut', () => {
    watch()
    phone(ids('r3', 10))
    expect(cuts).toHaveLength(0)
    phone([...ids('w3', 30), ...ids('r3', 30)])
    expect(cuts).toHaveLength(1)
    expect(cuts[0]?.day).toBe(DAY)
    expect(cuts[0]?.cut).toHaveLength(10)
    expect(cuts[0]?.cut.every((x) => x.startsWith('r3/'))).toBe(true)
  })

  it('cuts the same ids whichever phone is merged first', () => {
    const a = phone([...ids('w3', 30), ...ids('r3', 10)])
    const b = phone([...ids('r3', 25, 10), ...ids('s3', 10)])
    expect(mergeProgress(a, b).daily[DAY]).toEqual(mergeProgress(b, a).daily[DAY])
  })
})
