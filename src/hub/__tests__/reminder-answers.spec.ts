import { NOTIFICATION_ANSWERS_CALLER, type NotificationAnswerDeliverInput } from '@dominevo/types'
import { describe, expect, it } from 'vitest'
import { RATING } from '../../shared/fsrs.js'
import { addWords, completeReview, emptyProgress, reviewWord, setReminder, type Progress } from '../../shared/progress.js'
import { APPLIED_IDS_KEPT, diffOps, type ProgressOp } from '../../shared/progress-ops.js'
import { ProgressStore } from '../progress-store.js'
import { callerOf, deliverAnswer, type AnswerDeps } from '../reminder-answers.js'
import { POSTPONED_COLLECTION, RAISED_COLLECTION, postponementDue, type RaisedRow } from '../reminder-ledger.js'
import { memoryDoor } from './memory-door.js'

const PAIR = 'it-de'
const ZONE = 'Europe/Rome'
/** Monday 9 March 2026, 19:10 in Rome. */
const RAISED_AT = new Date('2026-03-09T18:10:00.000Z')
const ANSWERED_AT = new Date('2026-03-09T18:20:00.000Z')
const KEY = 'rem:u1:2026-03-09:0'
const HUND = 'hund:recognise'
const KATZE = 'katze:recognise'
const GAP = 'gap-warten-abc'

let counter = 0
const newId = (): string => `op${(counter += 1)}`
const reminder = { enabled: true, time: '19:00', days: [0, 1, 2, 3, 4, 5, 6], timeZone: ZONE }
const START = new Date('2026-03-01T08:00:00.000Z')
const learnerAt = (): Progress => setReminder(addWords(emptyProgress(PAIR, START), [{ id: HUND }, { id: 'katze:recognise' }], START), reminder, START)

interface World {
  readonly door: ReturnType<typeof memoryDoor>
  readonly store: ProgressStore
  readonly deps: AnswerDeps
  readonly setNow: (now: Date) => void
  /** What was said of postponed reminders. */
  readonly said: string[]
}

async function world(door = memoryDoor()): Promise<World> {
  let now = ANSWERED_AT
  const store = new ProgressStore(door, () => now)
  await store.init()
  const said: string[] = []
  const log = { info: (message: string, extras: { readonly meta: { readonly userId: string } }): void => void said.push(`${extras.meta.userId}: ${message}`) }
  return { door, store, said, deps: { store, ledger: store.reminders, log }, setNow: (next) => (now = next) }
}

const send = (store: ProgressStore, userId: string, to: Progress, from: Progress = emptyProgress(PAIR, START)): Promise<unknown> => store.apply(userId, PAIR, diffOps(from, to, newId))

const raised = (userId = 'u1'): RaisedRow => ({
  userId,
  occurrenceKey: KEY,
  pair: PAIR,
  day: '2026-03-09',
  raisedAt: RAISED_AT.toISOString(),
  seq: 0,
  steps: [
    { step: 's1', kind: 'word', cardId: HUND, subject: 'der Hund', choices: [{ id: 'a', text: 'il gatto' }, { id: 'b', text: 'il cane' }, { id: 'c', text: 'la sedia' }], correct: 'b' },
    { step: 's2', kind: 'sentence', cardId: GAP, lessonId: 'verbi', subject: 'Ich warte ___ den Bus.', choices: [{ id: 'a', text: 'an' }, { id: 'b', text: 'um' }, { id: 'c', text: 'auf' }], correct: 'c', reveal: 'warten auf + Akkusativ' },
  ],
  postponed: null,
})

async function seeded(): Promise<World> {
  const w = await world()
  await send(w.store, 'u1', learnerAt())
  await w.store.reminders.putRaised(raised())
  return w
}

const step = (over: Partial<NotificationAnswerDeliverInput> = {}): NotificationAnswerDeliverInput => ({
  answerId: 'a'.repeat(64),
  kind: 'step',
  occurrenceKey: KEY,
  userId: 'u1',
  stepId: 's1',
  choiceId: 'b',
  correct: true,
  answeredAt: ANSWERED_AT.getTime(),
  attempt: 1,
  ...over,
})

const choice = (choiceId: string, answeredAt: Date, over: Partial<NotificationAnswerDeliverInput> = {}): NotificationAnswerDeliverInput => ({
  answerId: `c-${choiceId}`,
  kind: 'choice',
  occurrenceKey: KEY,
  userId: 'u1',
  choiceId,
  answeredAt: answeredAt.getTime(),
  attempt: 1,
  ...over,
})

const deliver = (w: World, input: NotificationAnswerDeliverInput, caller: string | null = NOTIFICATION_ANSWERS_CALLER) => deliverAnswer(w.deps, input, caller)
const cardOf = async (w: World, id = HUND) => (await w.store.get('u1', PAIR))?.cards[id]

describe('an answer to a word of the reminder', () => {
  it('reviews the card as the app would: the card moves, the day is practised and marked', async () => {
    const w = await seeded()
    const expected = completeReview(reviewWord(learnerAt(), HUND, RATING.good, ANSWERED_AT, ZONE), '2026-03-09', [`c/${HUND}`], ANSWERED_AT)
    expect(await deliver(w, step())).toEqual({ status: 'accepted' })
    const after = await w.store.get('u1', PAIR)
    expect(after?.cards[HUND]).toEqual(expected.cards[HUND])
    expect(after?.days).toEqual(['2026-03-09'])
    expect(after?.daily).toEqual({ '2026-03-09': [`c/${HUND}`] })
    expect(after?.rev).toBeGreaterThan(1)
  })

  it('rates a wrong answer "again"', async () => {
    const w = await seeded()
    await deliver(w, step({ choiceId: 'a', correct: false }))
    expect(await cardOf(w)).toEqual(reviewWord(learnerAt(), HUND, RATING.again, ANSWERED_AT, ZONE).cards[HUND])
  })

  it('judges by the right choice it raised when the hand-over does not say', async () => {
    const w = await seeded()
    const { correct: _unsaid, ...unsaid } = step({ choiceId: 'a' })
    await deliver(w, unsaid)
    expect(await cardOf(w)).toEqual(reviewWord(learnerAt(), HUND, RATING.again, ANSWERED_AT, ZONE).cards[HUND])
    expect(await cardOf(w)).not.toEqual(reviewWord(learnerAt(), HUND, RATING.good, ANSWERED_AT, ZONE).cards[HUND])
  })

  it('is applied once, however many times it is handed over', async () => {
    const w = await seeded()
    await deliver(w, step())
    const once = await w.store.get('u1', PAIR)
    w.setNow(new Date('2026-03-12T09:00:00.000Z'))
    expect(await deliver(w, step({ attempt: 2 }))).toEqual({ status: 'accepted' })
    expect(await w.store.get('u1', PAIR)).toEqual(once)
  })

  it('is known again by its own id when the mark was lost, on every later hand-over', async () => {
    const w = await seeded()
    await deliver(w, step())
    const once = await w.store.get('u1', PAIR)
    for (const attempt of [2, 3]) {
      await w.store.reminders.putRaised(raised())
      // "accepted" and not "reviewed-today": the hub knows this very answer, not only that the word was reviewed.
      expect(await deliver(w, step({ attempt }))).toEqual({ status: 'accepted' })
    }
    expect(await w.store.get('u1', PAIR)).toEqual(once)
  })

  it('is not taken for another answer: a second one on another card is applied too', async () => {
    const w = await seeded()
    await w.store.reminders.putRaised({ ...raised(), steps: raised().steps.map((s) => (s.step === 's2' ? { ...s, kind: 'word', cardId: KATZE } : s)) })
    await deliver(w, step({ answerId: 'a'.repeat(64) }))
    await deliver(w, step({ answerId: 'b'.repeat(64), stepId: 's2', choiceId: 'c' }))
    expect([(await cardOf(w))?.reps, (await cardOf(w, KATZE))?.reps]).toEqual([1, 1])
  })

  it('is not applied again when the mark was lost and the remembered ids rolled over', async () => {
    const w = await seeded()
    await deliver(w, step())
    const once = await cardOf(w)
    // The mark on the step is lost (the row is written back as raised) and 300 other changes go by.
    await w.store.reminders.putRaised(raised())
    const filler: ProgressOp[] = Array.from({ length: APPLIED_IDS_KEPT }, (_, i) => ({ op: 'days', id: `filler-${i}`, days: [] }))
    for (let i = 0; i < filler.length; i += 100) await w.store.apply('u1', PAIR, filler.slice(i, i + 100))
    expect(await deliver(w, step({ attempt: 3 }))).toEqual({ status: 'ignored', reason: 'reviewed-today' })
    expect(await cardOf(w)).toEqual(once)
  })

  it('is ignored for a word the learner reviewed in the app that day', async () => {
    const w = await seeded()
    const inApp = reviewWord(learnerAt(), HUND, RATING.good, new Date('2026-03-09T18:15:00.000Z'), ZONE)
    await send(w.store, 'u1', inApp, learnerAt())
    const before = await cardOf(w)
    expect(await deliver(w, step())).toEqual({ status: 'ignored', reason: 'reviewed-today' })
    expect(await cardOf(w)).toEqual(before)
  })

  it('counts for the new day when it is given after midnight there', async () => {
    const w = await seeded()
    const inApp = reviewWord(learnerAt(), HUND, RATING.good, new Date('2026-03-09T12:00:00.000Z'), ZONE)
    await send(w.store, 'u1', inApp, learnerAt())
    // 00:30 in Rome on the 10th.
    const late = new Date('2026-03-09T23:30:00.000Z')
    w.setNow(late)
    expect(await deliver(w, step({ answeredAt: late.getTime() }))).toEqual({ status: 'accepted' })
    expect((await w.store.get('u1', PAIR))?.days).toContain('2026-03-10')
  })

  it('after midnight is ignored for a word the app reviewed since the question was asked', async () => {
    const w = await seeded()
    // Raised at 19:10, reviewed in the app at 19:30, tapped at 00:10 of the 10th.
    await send(w.store, 'u1', reviewWord(learnerAt(), HUND, RATING.good, new Date('2026-03-09T18:30:00.000Z'), ZONE), learnerAt())
    const before = await cardOf(w)
    const late = new Date('2026-03-09T23:10:00.000Z')
    w.setNow(late)
    expect(await deliver(w, step({ answeredAt: late.getTime() }))).toEqual({ status: 'ignored', reason: 'reviewed-today' })
    expect(await cardOf(w)).toEqual(before)
  })

  it('is ignored for a card that is gone, and for a step the reminder never had', async () => {
    const w = await world()
    await send(w.store, 'u1', setReminder(addWords(emptyProgress(PAIR, START), [{ id: 'katze:recognise' }], START), reminder, START))
    await w.store.reminders.putRaised(raised())
    expect(await deliver(w, step())).toEqual({ status: 'ignored', reason: 'no-card' })
    expect(await deliver(w, step({ stepId: 's9' }))).toEqual({ status: 'ignored', reason: 'unknown-step' })
  })

  it('is ignored from a person the reminder was not raised for, whose progress is not touched', async () => {
    const w = await seeded()
    await send(w.store, 'u2', learnerAt())
    const before = await w.store.get('u2', PAIR)
    expect(await deliver(w, step({ userId: 'u2' }))).toEqual({ status: 'ignored', reason: 'not-raised-for-this-person' })
    expect(await w.store.get('u2', PAIR)).toEqual(before)
    expect((await cardOf(w))?.reps).toBe(0)
  })

  it('is refused from anyone but the notification centre', async () => {
    const w = await seeded()
    await expect(deliver(w, step(), 'another-addon')).rejects.toThrow(/notification centre/)
    await expect(deliver(w, step(), null)).rejects.toThrow(/notification centre/)
    expect((await cardOf(w))?.reps).toBe(0)
  })

  it('throws when the store fails, so it is handed over again', async () => {
    const w = await seeded()
    const failing: AnswerDeps = { ...w.deps, store: { get: w.store.get.bind(w.store), inReminderQueue: w.store.inReminderQueue.bind(w.store), reviewFromNotification: () => Promise.reject(new Error('store down')) } }
    await expect(deliverAnswer(failing, step(), NOTIFICATION_ANSWERS_CALLER)).rejects.toThrow('store down')
    expect(await deliver(w, step({ attempt: 2 }))).toEqual({ status: 'accepted' })
  })
})

describe('an answer to the sentence of the reminder', () => {
  const sentence = (over: Partial<NotificationAnswerDeliverInput> = {}) => step({ answerId: 'sentence-answer', stepId: 's2', choiceId: 'c', correct: true, ...over })

  it('writes what the sentence activity writes: the day, its marker, and no card', async () => {
    const w = await seeded()
    expect(await deliver(w, sentence())).toEqual({ status: 'accepted' })
    const after = await w.store.get('u1', PAIR)
    expect(after?.daily).toEqual({ '2026-03-09': [`r0/${GAP}`] })
    expect(after?.days).toEqual(['2026-03-09'])
    expect(after?.cards).toEqual(learnerAt().cards)
    expect(after?.mistakes).toEqual({})
  })

  it('puts a wrong answer in the mistakes with the word that was picked', async () => {
    const w = await seeded()
    await deliver(w, sentence({ choiceId: 'a', correct: false }))
    const after = await w.store.get('u1', PAIR)
    expect(after?.daily).toEqual({ '2026-03-09': [`w0/${GAP}`] })
    expect(after?.mistakes[GAP]).toMatchObject({ wrong: 'an', day: '2026-03-09', rights: 0 })
  })

  it('is ignored when the learner answered that sentence in the app that day', async () => {
    const w = await seeded()
    await send(w.store, 'u1', completeReview(learnerAt(), '2026-03-09', [`w0/${GAP}`], ANSWERED_AT), learnerAt())
    expect(await deliver(w, sentence())).toEqual({ status: 'ignored', reason: 'reviewed-today' })
    expect((await w.store.get('u1', PAIR))?.daily).toEqual({ '2026-03-09': [`w0/${GAP}`] })
  })
})

describe('an answer to a sentence after midnight', () => {
  const late = new Date('2026-03-09T23:10:00.000Z')
  const tapped = step({ answerId: 'late-sentence', stepId: 's2', choiceId: 'c', correct: true, answeredAt: late.getTime() })

  it('is ignored when the app had that sentence since it was asked, and counts when it had it the day before that', async () => {
    const since = await seeded()
    await send(since.store, 'u1', completeReview(learnerAt(), '2026-03-09', [`r0/${GAP}`], ANSWERED_AT), learnerAt())
    since.setNow(late)
    expect(await deliver(since, tapped)).toEqual({ status: 'ignored', reason: 'reviewed-today' })
    const earlier = await seeded()
    await send(earlier.store, 'u1', completeReview(learnerAt(), '2026-03-08', [`r0/${GAP}`], ANSWERED_AT), learnerAt())
    earlier.setNow(late)
    expect(await deliver(earlier, tapped)).toEqual({ status: 'accepted' })
  })
})

describe('answers that arrive at the same time', () => {
  it('to two steps of one reminder are both kept on its row', async () => {
    const w = await seeded()
    const both = await Promise.all([deliver(w, step({ answerId: 'first' })), deliver(w, step({ answerId: 'second', stepId: 's2', choiceId: 'c' }))])
    expect(both).toEqual([{ status: 'accepted' }, { status: 'accepted' }])
    expect((await w.store.reminders.raised('u1', KEY))?.steps.map((s) => s.applied)).toEqual(['first', 'second'])
  })

  it('from a step and a button are both kept', async () => {
    const w = await seeded()
    await Promise.all([deliver(w, step({ answerId: 'first' })), deliver(w, choice('h1', ANSWERED_AT))])
    const row = await w.store.reminders.raised('u1', KEY)
    expect([row?.steps[0]?.applied, row?.postponed?.choice]).toEqual(['first', 'h1'])
  })

  it('from the two buttons: the first one stands', async () => {
    const w = await seeded()
    const both = await Promise.all([deliver(w, choice('h1', ANSWERED_AT)), deliver(w, choice('tm', ANSWERED_AT))])
    expect(both).toEqual([{ status: 'accepted' }, { status: 'ignored', reason: 'already-postponed' }])
    expect((await w.store.reminders.postponements()).map((p) => p.kind)).toEqual(['at'])
  })
})

describe('callerOf', () => {
  it('reads the stamp of the transport, and nothing else as one', () => {
    expect(callerOf({ ...step(), callerAddonId: NOTIFICATION_ANSWERS_CALLER })).toBe(NOTIFICATION_ANSWERS_CALLER)
    expect(callerOf({ callerAddonId: 'another-addon' })).toBe('another-addon')
    for (const unstamped of [step(), { callerAddonId: '' }, { callerAddonId: 7 }, { callerAddonId: null }]) expect(callerOf(unstamped)).toBeNull()
  })
})

describe('a reminder sent again later', () => {
  /** 07:30 in Rome on Tuesday the 10th. */
  const EARLY = new Date('2026-03-10T06:30:00.000Z')

  it('in one hour: due an hour after the tap, whenever the hand-over arrives', async () => {
    const w = await seeded()
    expect(await deliver(w, choice('h1', ANSWERED_AT))).toEqual({ status: 'accepted' })
    const [kept] = await w.store.reminders.postponements()
    expect(kept).toEqual({ userId: 'u1', kind: 'at', dueAt: ANSWERED_AT.getTime() + 3_600_000, seq: 0, pair: PAIR, tappedKey: KEY })
    if (kept === undefined) throw new Error('nothing was kept')
    expect(postponementDue(kept, new Date(ANSWERED_AT.getTime() + 3_599_000), ZONE)).toBe(false)
    expect(postponementDue(kept, new Date(ANSWERED_AT.getTime() + 3_600_000), ZONE)).toBe(true)
  })

  /** Whether a "tomorrow morning" tapped at `tap` is due at `at`. */
  async function dueAfterTap(tap: string): Promise<(at: string) => boolean> {
    const w = await seeded()
    await deliver(w, choice('tm', new Date(tap)))
    const [kept] = await w.store.reminders.postponements()
    if (kept === undefined) throw new Error('nothing was kept')
    return (at) => postponementDue(kept, new Date(at), ZONE)
  }

  it('tomorrow morning tapped in the night is the coming morning, until the night ends at 08:00', async () => {
    // 00:30, and 07:59, in Rome on the 10th.
    for (const tap of ['2026-03-09T23:30:00.000Z', '2026-03-10T06:59:00.000Z']) {
      const due = await dueAfterTap(tap)
      expect(due('2026-03-10T06:59:00.000Z')).toBe(false)
      expect(due('2026-03-10T07:00:00.000Z')).toBe(true) // 08:00 the same day
    }
    const byDay = await dueAfterTap('2026-03-10T07:00:00.000Z') // 08:00
    expect(byDay('2026-03-10T22:59:00.000Z')).toBe(false)
    expect(byDay('2026-03-11T07:00:00.000Z')).toBe(true)
  })

  it.each([
    ['the clock goes forward', '2026-03-28T23:30:00.000Z', '2026-03-29T05:59:00.000Z', '2026-03-29T06:00:00.000Z'],
    ['the clock goes back', '2026-10-24T22:30:00.000Z', '2026-10-25T06:59:00.000Z', '2026-10-25T07:00:00.000Z'],
    ['the evening before the clock goes forward', '2026-03-28T19:00:00.000Z', '2026-03-29T05:59:00.000Z', '2026-03-29T06:00:00.000Z'],
  ])('tomorrow morning is 08:00 on the clock there in the night %s', async (_name, tap, before, at) => {
    const due = await dueAfterTap(tap)
    expect([due(before), due(at)]).toEqual([false, true])
  })

  it('says that a postponed reminder is dropped when another one is postponed after it, and not for the same tap', async () => {
    const w = await seeded()
    await deliver(w, choice('h1', ANSWERED_AT))
    await deliver(w, choice('h1', ANSWERED_AT, { attempt: 2 }))
    expect(w.said).toEqual([])
    const other = 'rem:u1:2026-03-10:0'
    await w.store.reminders.putRaised({ ...raised(), occurrenceKey: other })
    await deliver(w, choice('h1', EARLY, { occurrenceKey: other }))
    expect(w.said).toEqual(['u1: a postponed reminder is dropped (another one was postponed after it)'])
  })

  it('tomorrow morning tapped by day: not before 08:00 of the next local day', async () => {
    const w = await seeded()
    await deliver(w, choice('tm', new Date('2026-03-10T07:15:00.000Z')))
    const [kept] = await w.store.reminders.postponements()
    expect(kept).toEqual({ userId: 'u1', kind: 'morning', fromDay: '2026-03-10', seq: 0, pair: PAIR, tappedKey: KEY })
    if (kept === undefined) throw new Error('nothing was kept')
    const due = (iso: string): boolean => postponementDue(kept, new Date(iso), ZONE)
    expect(due('2026-03-10T07:30:00.000Z')).toBe(false) // 08:30 the same day
    expect(due('2026-03-10T22:59:00.000Z')).toBe(false) // 23:59 the same day
    expect(due('2026-03-11T06:59:00.000Z')).toBe(false) // 07:59 the next day
    expect(due('2026-03-11T07:00:00.000Z')).toBe(true) // 08:00 the next day
    expect(due('2026-03-12T05:00:00.000Z')).toBe(true) // a hub that was down a whole day
  })

  it('is kept once: the same tap handed over twice, and a second button after the first', async () => {
    const w = await seeded()
    await deliver(w, choice('h1', ANSWERED_AT))
    expect(await deliver(w, choice('h1', ANSWERED_AT, { attempt: 2 }))).toEqual({ status: 'accepted' })
    expect(await deliver(w, choice('tm', ANSWERED_AT))).toEqual({ status: 'ignored', reason: 'already-postponed' })
    expect(await w.store.reminders.postponements()).toHaveLength(1)
    expect((await w.store.reminders.postponements())[0]?.kind).toBe('at')
  })

  it('survives a restart: a new store over the same rows still holds it and the reminder it answers', async () => {
    const w = await seeded()
    await deliver(w, choice('tm', EARLY))
    const again = await world(w.door)
    expect(await again.store.reminders.postponements()).toEqual([{ userId: 'u1', kind: 'morning', fromDay: '2026-03-09', seq: 0, pair: PAIR, tappedKey: KEY }])
    expect(await deliver(again, step())).toEqual({ status: 'accepted' })
    expect(await deliver(again, choice('tm', EARLY, { attempt: 2 }))).toEqual({ status: 'accepted' })
  })

  it('ignores a button it never offered, another person, and a caller that is not the centre', async () => {
    const w = await seeded()
    expect(await deliver(w, choice('zz', ANSWERED_AT))).toEqual({ status: 'ignored', reason: 'unknown-choice' })
    expect(await deliver(w, choice('h1', ANSWERED_AT, { userId: 'u2' }))).toEqual({ status: 'ignored', reason: 'not-raised-for-this-person' })
    await expect(deliver(w, choice('h1', ANSWERED_AT), 'another-addon')).rejects.toThrow(/notification centre/)
    expect(await w.store.reminders.postponements()).toEqual([])
  })
})

describe('the rows of the reminders', () => {
  it('are declared with the store, read back as written, and gone with the learner', async () => {
    const w = await seeded()
    expect(w.door.declared).toEqual(expect.arrayContaining([RAISED_COLLECTION, POSTPONED_COLLECTION]))
    expect(await w.store.reminders.raised('u1', KEY)).toEqual(raised())
    expect(await w.store.reminders.raised('u2', KEY)).toBeNull()
    await deliver(w, choice('h1', ANSWERED_AT))
    await w.store.deleteUser('u1')
    expect(await w.store.reminders.raised('u1', KEY)).toBeNull()
    expect(await w.store.reminders.postponements()).toEqual([])
  })

  it('of reminders older than three days are removed', async () => {
    const w = await seeded()
    await w.store.reminders.putRaised({ ...raised(), occurrenceKey: 'rem:u1:2026-03-05:0', raisedAt: '2026-03-05T19:00:00.000Z' })
    await w.store.reminders.putRaised({ ...raised(), occurrenceKey: 'rem:u1:2026-03-06:0', raisedAt: '2026-03-06T19:00:00.000Z' })
    expect(await w.store.reminders.dropRaisedBefore('2026-03-06')).toBe(1)
    expect(await w.store.reminders.raised('u1', 'rem:u1:2026-03-05:0')).toBeNull()
    expect(await w.store.reminders.raised('u1', 'rem:u1:2026-03-06:0')).not.toBeNull()
    expect(await w.store.reminders.raised('u1', KEY)).not.toBeNull()
  })
})
