import { describe, expect, it } from 'vitest'
import { applyOps, diffOps, ackOf, AckSchema } from '../progress-ops.js'
import { ACTIVITIES, emptyProgress, setActivities, type Progress } from '../progress.js'
import { readProgress } from '../progress-read.js'
import { adoptRemote, runSync, type SyncPort } from '../sync.js'

const NOW = new Date('2030-03-10T08:00:00.000Z')
const PAIR = 'it-de'
const newId = (() => {
  let n = 0
  return (): string => `id-${(n += 1)}`
})()

/** A document as an app of six activities stored it: no count beside the choice. */
function olderDocument(activities: readonly string[]): unknown {
  const { activitiesKnown: _count, ...rest } = emptyProgress(PAIR, NOW)
  return { ...rest, activities, level: 'A2', settingsRev: 4 }
}
const read = (value: unknown): Progress | undefined => readProgress(JSON.parse(JSON.stringify(value)), PAIR, NOW)?.progress

describe('an activity added after the learner chose', () => {
  it('is on for who had already chosen, and nothing else of the choice changes', () => {
    const p = read(olderDocument(['cards', 'writing']))
    expect(p?.activities).toEqual(['cards', 'writing', 'sentences'])
    expect(p?.level).toBe('A2')
    expect(p?.settingsRev).toBe(4)
  })

  it('stays off once it was turned off', () => {
    const off = setActivities(emptyProgress(PAIR, NOW), ['cards', 'writing'], NOW)
    expect(read(off)?.activities).toEqual(['cards', 'writing'])
  })

  it('an older app that saves its own list leaves it as it is on the hub, on or off', () => {
    const older = { op: 'settings' as const, id: 'old', basedOn: 0, activities: ['cards' as const] }
    const on = applyOps(emptyProgress(PAIR, NOW), [older], [], NOW).progress
    expect(on.activities).toEqual(['cards', 'sentences'])
    const off = applyOps(setActivities(emptyProgress(PAIR, NOW), ['cards', 'writing'], NOW), [older], [], NOW).progress
    expect(off.activities).toEqual(['cards'])
  })

  it('this app turns it off on the hub: its operation says how many activities it knew', () => {
    const before = emptyProgress(PAIR, NOW)
    const ops = diffOps(before, setActivities(before, ['cards'], NOW), newId)
    expect(ops).toMatchObject([{ op: 'settings', activities: ['cards'], activitiesKnown: ACTIVITIES.length }])
    expect(applyOps(before, ops, [], NOW).progress.activities).toEqual(['cards'])
  })

  it('an answer of the hub that does not say how many it knew does not turn it off on the phone', async () => {
    const start = emptyProgress(PAIR, NOW)
    const changed = { ...start, level: 'A2' as const }
    const port: SyncPort = {
      fetch: async () => ({ progress: null, notModified: true }),
      send: async (_pair, ops) => {
        const { activitiesKnown: _known, ...settings } = ackOf(start, ops.length).settings
        return AckSchema.parse({ rev: 1, applied: ops.length, settings: { ...settings, settingsRev: 1, level: 'A2', activities: ACTIVITIES.slice(0, 6) } })
      },
    }
    const synced = await runSync({ progress: changed, outbox: diffOps(start, changed, newId) }, port, newId, NOW)
    expect(synced.state.progress.activities).toEqual(ACTIVITIES)
  })

  it('the choice of the hub, off included, reaches the other phone', () => {
    const hub = { ...setActivities(emptyProgress(PAIR, NOW), ['writing'], NOW), settingsRev: 2 }
    expect(adoptRemote(emptyProgress(PAIR, NOW), hub, []).activities).toEqual(['writing'])
  })
})
