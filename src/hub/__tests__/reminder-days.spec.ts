/**
 * The reminders of a learner over some days: the real store, the real answers and the tick together, so what a tap
 * stores is what the tick reads. The hub here is only the clock: a tick that is not run is a hub that was down.
 */
import { NOTIFICATION_ANSWERS_CALLER, type NotificationAnswerDeliverOutput, type NotificationRaiseInput, type NotificationRaiseResult } from '@dominevo/types'
import { describe, expect, it } from 'vitest'
import { addWords, emptyProgress, setReminder } from '../../shared/progress.js'
import { diffOps } from '../../shared/progress-ops.js'
import { ProgressStore } from '../progress-store.js'
import { deliverAnswer } from '../reminder-answers.js'
import { POSTPONED_COLLECTION, RAISED_COLLECTION } from '../reminder-ledger.js'
import { runReminderTick, type ReminderTick } from '../reminders.js'
import { memoryDoor } from './memory-door.js'

const PAIR = 'it-de'
const START = new Date('2026-03-01T08:00:00.000Z')
const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6]

interface Learner {
  /** Runs one tick at this instant (UTC, the learner's zone here). */
  readonly tick: (at: string) => Promise<void>
  /** A tap on the reminder that was raised under this key. */
  readonly tap: (occurrenceKey: string, choiceId: 'h1' | 'tm', at: string) => Promise<NotificationAnswerDeliverOutput>
  /** When each reminder reached the learner: a key the centre already holds makes none. */
  readonly got: readonly string[]
  /** The keys of those reminders, in the same order. */
  readonly keys: readonly string[]
  readonly door: ReturnType<typeof memoryDoor>
  readonly store: ProgressStore
  /** Runs inside the next raise, before the centre answers. */
  duringRaise: (() => Promise<void>) | null
  /** While true every raise fails. */
  centreDown: boolean
}

async function learnerWith(time: string): Promise<Learner> {
  let now = START
  let ids = 0
  const door = memoryDoor()
  const store = new ProgressStore(door, () => now)
  await store.init()
  const empty = emptyProgress(PAIR, START)
  const studying = setReminder(addWords(empty, [{ id: 'hund:recognise' }], START), { enabled: true, time, days: EVERY_DAY, timeZone: 'UTC' }, START)
  await store.apply('u1', PAIR, diffOps(empty, studying, () => `op${(ids += 1)}`))
  const got: string[] = []
  const keys: string[] = []
  const raise = async (input: NotificationRaiseInput): Promise<{ results: NotificationRaiseResult[] }> => {
    const during = learner.duringRaise
    learner.duringRaise = null
    await during?.()
    if (learner.centreDown) return { results: [{ recipient: 0, status: 'failed', error: 'store down' }] }
    if (keys.includes(input.occurrenceKey)) return { results: [{ recipient: 0, status: 'duplicate', deliveryId: 'd' }] }
    keys.push(input.occurrenceKey)
    got.push(now.toISOString().slice(5, 16))
    return { results: [{ recipient: 0, targetId: 't1', status: 'queued', deliveryId: 'd' }] }
  }
  const tick: ReminderTick = { source: store, raiser: { raise }, course: () => [], log: { warn: () => undefined, info: () => undefined }, state: { cleanedDay: null } }
  const learner: Learner = {
    tick: async (at) => {
      now = new Date(at)
      await runReminderTick(tick, now)
    },
    tap: (occurrenceKey, choiceId, at) =>
      deliverAnswer(
        { store, ledger: store.reminders, log: { info: () => undefined } },
        { answerId: `${occurrenceKey}|${choiceId}`, kind: 'choice', occurrenceKey, userId: 'u1', choiceId, answeredAt: new Date(at).getTime(), attempt: 1 },
        NOTIFICATION_ANSWERS_CALLER,
      ),
    got,
    keys,
    door,
    store,
    duringRaise: null,
    centreDown: false,
  }
  return learner
}

const last = (l: Learner): string => l.keys.at(-1) ?? 'none'
const ACCEPTED = { status: 'accepted' }

describe('the day "in 1 hour" belongs to', () => {
  it('tapped after midnight it is still of the evening before: the next evening has its own', async () => {
    const l = await learnerWith('22:00')
    await l.tick('2026-03-09T22:00:00.000Z')
    await l.tap(last(l), 'h1', '2026-03-10T00:10:00.000Z')
    await l.tick('2026-03-10T01:10:00.000Z')
    await l.tick('2026-03-10T22:00:00.000Z')
    expect(l.got).toEqual(['03-09T22:00', '03-10T01:10', '03-10T22:00'])
  })

  it('the night ends at 08:00: a tap at 07:59 is of the evening before, one at 08:00 takes the place of that evening', async () => {
    const before = await learnerWith('22:00')
    await before.tick('2026-03-09T22:00:00.000Z')
    await before.tap(last(before), 'h1', '2026-03-10T07:59:00.000Z')
    await before.tick('2026-03-10T08:59:00.000Z')
    await before.tick('2026-03-10T22:00:00.000Z')
    expect(before.got).toEqual(['03-09T22:00', '03-10T08:59', '03-10T22:00'])

    const after = await learnerWith('22:00')
    await after.tick('2026-03-09T22:00:00.000Z')
    await after.tap(last(after), 'h1', '2026-03-10T08:00:00.000Z')
    await after.tick('2026-03-10T09:00:00.000Z')
    await after.tick('2026-03-10T22:00:00.000Z')
    expect(after.got).toEqual(['03-09T22:00', '03-10T09:00'])
  })

  it('with a daily reminder at 07:00 the night ends then: the one of 07:00, sent again at 08:05, is the only other one that day', async () => {
    const l = await learnerWith('07:00')
    await l.tick('2026-03-10T07:00:00.000Z')
    await l.tap(last(l), 'h1', '2026-03-10T07:05:00.000Z')
    await l.tick('2026-03-10T08:05:00.000Z')
    await l.tick('2026-03-10T08:06:00.000Z')
    await l.tick('2026-03-11T07:00:00.000Z')
    expect(l.got).toEqual(['03-10T07:00', '03-10T08:05', '03-11T07:00'])
  })

  it('tapped just before a daily reminder at 07:00 it is overtaken by it: one that morning, not two', async () => {
    const l = await learnerWith('07:00')
    await l.tick('2026-03-09T07:00:00.000Z')
    await l.tap(last(l), 'h1', '2026-03-10T06:50:00.000Z')
    await l.tick('2026-03-10T07:00:00.000Z')
    await l.tick('2026-03-10T07:50:00.000Z')
    expect(l.got).toEqual(['03-09T07:00', '03-10T07:00'])
    expect(await l.store.reminders.postponements()).toEqual([])
  })
})

describe('"tomorrow morning" tapped after midnight', () => {
  it('comes at 08:00 of the same day, once, in place of the one of that evening', async () => {
    const l = await learnerWith('22:00')
    await l.tick('2026-03-09T22:00:00.000Z')
    await l.tap(last(l), 'tm', '2026-03-10T00:30:00.000Z')
    await l.tick('2026-03-10T07:59:00.000Z')
    await l.tick('2026-03-10T08:00:00.000Z')
    await l.tick('2026-03-10T22:00:00.000Z')
    await l.tick('2026-03-11T22:00:00.000Z')
    expect(l.got).toEqual(['03-09T22:00', '03-10T08:00', '03-11T22:00'])
  })
})

describe('a postponed reminder that a hub that was down did not send', () => {
  it('goes once with the daily one of the next day, not beside it', async () => {
    const l = await learnerWith('19:00')
    await l.tick('2026-03-09T19:00:00.000Z')
    await l.tap(last(l), 'h1', '2026-03-09T19:10:00.000Z')
    await l.tick('2026-03-10T19:05:00.000Z')
    await l.tick('2026-03-10T19:06:00.000Z')
    expect(l.got).toEqual(['03-09T19:00', '03-10T19:05'])
    expect(await l.store.reminders.postponements()).toEqual([])
  })

  it('sent during the next day takes the place of the daily one of that evening', async () => {
    const l = await learnerWith('19:00')
    await l.tick('2026-03-09T19:00:00.000Z')
    await l.tap(last(l), 'h1', '2026-03-09T19:10:00.000Z')
    await l.tick('2026-03-10T12:00:00.000Z')
    await l.tick('2026-03-10T19:00:00.000Z')
    expect(l.got).toEqual(['03-09T19:00', '03-10T12:00'])
  })

  it('goes once beside a daily one before 08:00 too', async () => {
    const l = await learnerWith('07:00')
    await l.tick('2026-03-09T07:00:00.000Z')
    await l.tap(last(l), 'h1', '2026-03-10T06:50:00.000Z')
    await l.tick('2026-03-10T07:55:00.000Z')
    await l.tick('2026-03-10T07:56:00.000Z')
    expect(l.got).toEqual(['03-09T07:00', '03-10T07:55'])
    expect(await l.store.reminders.postponements()).toEqual([])
  })

  it('still takes answers after an outage of more than three days', async () => {
    const l = await learnerWith('19:00')
    await l.tick('2026-03-09T19:00:00.000Z')
    await l.tap(last(l), 'h1', '2026-03-09T19:10:00.000Z')
    await l.tick('2026-03-14T19:05:00.000Z')
    expect(l.got).toEqual(['03-09T19:00', '03-14T19:05'])
    expect(await l.tap(last(l), 'h1', '2026-03-14T19:10:00.000Z')).toEqual(ACCEPTED)
  })

  it('still takes answers when the centre refused it for more than three days', async () => {
    const l = await learnerWith('19:00')
    await l.tick('2026-03-09T19:00:00.000Z')
    await l.tap(last(l), 'h1', '2026-03-09T19:10:00.000Z')
    l.centreDown = true
    await l.tick('2026-03-09T20:10:00.000Z')
    l.centreDown = false
    await l.tick('2026-03-14T12:00:00.000Z')
    await l.tick('2026-03-15T12:00:00.000Z')
    expect(l.got).toEqual(['03-09T19:00', '03-14T12:00'])
    expect(await l.tap(last(l), 'h1', '2026-03-15T12:10:00.000Z')).toEqual(ACCEPTED)
  })
})

describe('the key of a postponed reminder', () => {
  it('is of the reminder that was tapped: "in 1 hour" on the one of yesterday and on the one of today are two', async () => {
    const l = await learnerWith('19:00')
    await l.tick('2026-03-09T19:00:00.000Z')
    const yesterday = last(l)
    await l.tick('2026-03-10T19:00:00.000Z')
    const today = last(l)
    await l.tap(yesterday, 'h1', '2026-03-10T19:05:00.000Z')
    await l.tick('2026-03-10T20:05:00.000Z')
    await l.tap(today, 'h1', '2026-03-10T20:30:00.000Z')
    await l.tick('2026-03-10T21:30:00.000Z')
    expect(l.got).toEqual(['03-09T19:00', '03-10T19:00', '03-10T20:05', '03-10T21:30'])
    expect(new Set(l.keys).size).toBe(4)
  })

  it('is the same for the same tap handed over again after the reminder went: still one', async () => {
    const l = await learnerWith('19:00')
    await l.tick('2026-03-09T19:00:00.000Z')
    const tapped = last(l)
    const row = await l.store.reminders.raised('u1', tapped)
    if (row === null) throw new Error('no row')
    await l.tap(tapped, 'h1', '2026-03-09T19:10:00.000Z')
    await l.tick('2026-03-09T20:10:00.000Z')
    // The mark of the tap was lost, so the second hand-over stores it again.
    await l.store.reminders.putRaised(row)
    await l.tap(tapped, 'h1', '2026-03-09T19:10:00.000Z')
    await l.tick('2026-03-09T20:11:00.000Z')
    expect(l.got).toEqual(['03-09T19:00', '03-09T20:10'])
  })

  it('does not grow with every "in 1 hour"', async () => {
    const l = await learnerWith('08:00')
    await l.tick('2026-03-09T08:00:00.000Z')
    for (let hour = 8; hour < 20; hour += 1) {
      const at = (h: number): string => `2026-03-09T${String(h).padStart(2, '0')}:00:00.000Z`
      await l.tap(last(l), 'h1', at(hour))
      await l.tick(at(hour + 1))
    }
    expect(new Set(l.keys).size).toBe(13)
    expect(last(l).length).toBeLessThanOrEqual((l.keys[0]?.length ?? 0) + 4)
  })
})

describe('a tap stored while another reminder is being raised', () => {
  it('is kept: only the postponement that was sent is forgotten', async () => {
    const l = await learnerWith('19:00')
    await l.tick('2026-03-09T19:00:00.000Z')
    const yesterday = last(l)
    await l.tick('2026-03-10T19:00:00.000Z')
    const today = last(l)
    await l.tap(yesterday, 'h1', '2026-03-10T19:05:00.000Z')
    l.duringRaise = async () => {
      await l.tap(today, 'tm', '2026-03-10T20:05:00.000Z')
    }
    await l.tick('2026-03-10T20:05:00.000Z')
    expect((await l.store.reminders.postponements()).map((p) => p.kind)).toEqual(['morning'])
    await l.tick('2026-03-11T08:00:00.000Z')
    expect(l.got.at(-1)).toBe('03-11T08:00')
  })
})

describe('rows stored before the key of the tapped reminder was kept', () => {
  it('a postponement without it is sent once and forgotten, and the reminder it makes can be postponed', async () => {
    const l = await learnerWith('19:00')
    await l.tick('2026-03-09T19:00:00.000Z')
    const dueAt = new Date('2026-03-09T20:10:00.000Z').getTime()
    await l.door.upsert(POSTPONED_COLLECTION, ['userId', 'scope'], [{ userId: 'u1', scope: 'postpone', kind: 'at', dueAt, fromDay: null, seq: 0, pair: PAIR, tappedKey: null }])
    await l.tick('2026-03-09T20:10:00.000Z')
    await l.tick('2026-03-09T20:11:00.000Z')
    expect(l.got).toEqual(['03-09T19:00', '03-09T20:10'])
    expect(await l.store.reminders.postponements()).toEqual([])
    expect(await l.tap(last(l), 'h1', '2026-03-09T20:20:00.000Z')).toEqual(ACCEPTED)
  })

  it('a reminder raised under an older key takes its tap, and what comes of it is a new one', async () => {
    const l = await learnerWith('19:00')
    const old = 'rem:u1:2026-03-10:1'
    l.door.upsert(RAISED_COLLECTION, ['userId', 'occurrenceKey'], [{ userId: 'u1', occurrenceKey: old, pair: PAIR, day: '2026-03-10', raisedAt: '2026-03-10T08:00:00.000Z', seq: 1, steps: [], postponed: null }])
    expect(await l.tap(old, 'h1', '2026-03-10T08:10:00.000Z')).toEqual(ACCEPTED)
    await l.tick('2026-03-10T09:10:00.000Z')
    expect(l.got).toEqual(['03-10T09:10'])
    expect(last(l)).not.toBe(old)
  })
})
