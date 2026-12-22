import { describe, expect, it } from 'vitest'
import { applyOps, clampOp, type ProgressOp } from '../progress-ops.js'
import { addWords, emptyProgress } from '../progress.js'

const NOW = new Date('2026-03-10T08:00:00.000Z')
const card = (lastReview: string | null, due: string) => ({ due, stability: 2, difficulty: 5, reps: 1, lapses: 0, lastReview, state: 'review' as const })

describe('the hub does not trust a client clock', () => {
  it('a card reviewed in the future is reviewed now, with its interval kept', () => {
    const op: ProgressOp = { op: 'cards', id: 'c', cards: { w1: card('2026-03-20T08:00:00.000Z', '2026-03-22T08:00:00.000Z') } }
    const clamped = clampOp(op, NOW)
    expect(clamped?.op === 'cards' ? clamped.cards['w1'] : null).toMatchObject({ lastReview: NOW.toISOString(), due: '2026-03-12T08:00:00.000Z' })
  })

  it('a future review cannot win the merge over a real later one', () => {
    const base = addWords(emptyProgress('en-it', NOW), [{ id: 'w1' }], NOW)
    const real = applyOps(base, [{ op: 'cards', id: 'a', cards: { w1: card('2026-03-09T08:00:00.000Z', '2026-03-12T08:00:00.000Z') } }], [], NOW)
    const bogus = applyOps(real.progress, [{ op: 'cards', id: 'b', cards: { w1: card('2027-01-01T08:00:00.000Z', '2027-02-01T08:00:00.000Z') } }], real.appliedIds, NOW)
    expect(bogus.progress.cards['w1']?.lastReview).toBe(NOW.toISOString())
    expect(Date.parse(bogus.progress.cards['w1']?.due ?? '')).toBeLessThan(Date.parse('2026-05-01T00:00:00.000Z'))
  })

  it('a practised day later than any time zone has reached is dropped; one ahead only by the zone (UTC+14) is kept', () => {
    const tomorrowOnlyInTheZone: ProgressOp = { op: 'days', id: 'd1', days: ['2026-03-10', '2026-03-11'] }
    const clamped = clampOp({ op: 'days', id: 'd2', days: ['2026-03-10', '2026-03-12', '2030-01-01'] }, NOW)
    expect(clamped?.op === 'days' ? clamped.days : null).toEqual(['2026-03-10'])
    // 08:00 UTC is 22:00 in UTC+14: the 11th is not yet reached there, and 2026-03-10 is the latest day.
    const late = new Date('2026-03-10T11:00:00.000Z') // 01:00 on the 11th in UTC+14
    const kept = clampOp(tomorrowOnlyInTheZone, late)
    expect(kept?.op === 'days' ? kept.days : null).toEqual(['2026-03-10', '2026-03-11'])
    expect(clampOp({ op: 'daily', id: 'x', day: '2030-01-01', blocks: ['a'] }, NOW)).toBeNull()
  })

  it('a day op with only future days applies nothing', () => {
    const r = applyOps(emptyProgress('en-it', NOW), [{ op: 'days', id: 'd', days: ['2031-01-01'] }], [], NOW)
    expect(r.applied).toBe(0)
    expect(r.progress.rev).toBe(0)
  })
})

describe('a settings replay does not revert newer settings', () => {
  it('an op based on an older settings revision is ignored even when its id was forgotten', () => {
    const first = applyOps(emptyProgress('en-it', NOW), [{ op: 'settings', id: 's1', basedOn: 0, level: 'B1' }], [], NOW)
    const second = applyOps(first.progress, [{ op: 'settings', id: 's2', basedOn: 1, level: 'C1' }], first.appliedIds, NOW)
    expect(second.progress.level).toBe('C1')
    // s1 comes back after its id fell out of the remembered window.
    const replay = applyOps(second.progress, [{ op: 'settings', id: 's1', basedOn: 0, level: 'B1' }], [], NOW)
    expect(replay.progress.level).toBe('C1')
    expect(replay.progress.settingsRev).toBe(second.progress.settingsRev)
    expect(replay.applied).toBe(0)
    expect(replay.progress.rev).toBe(second.progress.rev)
  })
})
