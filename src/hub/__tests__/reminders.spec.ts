import type { NotificationRaiseInput, NotificationRaiseOutput, NotificationRaiseResult } from '@dominevo/types'
import { describe, expect, it } from 'vitest'
import type { Lesson, LessonItem, LevelContent } from '../../shared/content-schema.js'
import { finishLesson } from '../../shared/__tests__/fixtures.js'
import { addWords, emptyProgress, setGuessWords, setReminder, type Progress } from '../../shared/progress.js'
import { says } from '../../shared/sentences/__tests__/course.js'
import type { ReminderCandidate } from '../progress-store.js'
import type { Postponement, RaisedRow } from '../reminder-ledger.js'
import { REMINDER_KEEP_MS, runReminderTick, type ReminderRows, type ReminderTick } from '../reminders.js'

/** Monday 9 March 2026, 19:10 UTC. */
const MON_EVENING = new Date('2026-03-09T19:10:00.000Z')
const HUND = 'hund:recognise'
const KATZE = 'katze:recognise'

const noun = (id: string, term: string, meaning: string): LessonItem => ({ id, kind: 'word', pos: 'noun', term, meaning, level: 'A1', gender: 'masculine', examples: [says(`Das ist ${term}.`)] })
const LESSON: Lesson = {
  id: 'casa',
  title: 'Casa',
  canDo: 'So farlo.',
  topic: 'personal',
  grammar: 'nomi',
  intro: { text: 'Regola.', examples: [says('Eins.'), says('Zwei.')] },
  items: [noun('hund', 'Hund', 'il cane'), noun('katze', 'Katze', 'il gatto'), noun('tisch', 'Tisch', 'il tavolo'), noun('stuhl', 'Stuhl', 'la sedia')],
  exercises: [],
}
const COURSE: readonly LevelContent[] = [{ id: 'it-de-a1', from: 'it', to: 'de', level: 'A1', title: 'A1', version: '1.0.0', units: [{ schemaVersion: 2, pair: 'it-de', level: 'A1', id: 'unita', title: 'Unità', lessons: [LESSON] }] }]

const progress = (enabled = true, pair = 'it-de', words = [HUND, KATZE]): Progress =>
  setReminder(addWords(emptyProgress(pair, MON_EVENING), words.map((id) => ({ id })), MON_EVENING), { enabled, time: '19:00', days: [0, 1, 2, 3, 4, 5, 6], timeZone: 'UTC', locale: 'it' }, MON_EVENING)

type Answer = (input: NotificationRaiseInput) => readonly NotificationRaiseResult[] | Error
const queued: Answer = () => [{ recipient: 0, targetId: 't1', status: 'queued', deliveryId: 'd1' }]

function fixture(candidates: readonly ReminderCandidate[], answer: Answer = queued, postponed: readonly Postponement[] = []) {
  const reminded: string[] = []
  const raises: NotificationRaiseInput[] = []
  const rows = new Map<string, RaisedRow>()
  const pending = [...postponed]
  const warnings: string[] = []
  const reminders: ReminderRows = {
    raised: async (userId, occurrenceKey) => rows.get(`${userId}|${occurrenceKey}`) ?? null,
    putRaised: async (row) => {
      rows.set(`${row.userId}|${row.occurrenceKey}`, row)
    },
    postponements: async () => [...pending],
    clearPostponement: async (userId) => {
      for (let i = pending.length - 1; i >= 0; i -= 1) if (pending[i]?.userId === userId) pending.splice(i, 1)
    },
    dropRaisedBefore: async (day) => {
      let removed = 0
      for (const [key, row] of rows) {
        if (row.day < day) {
          rows.delete(key)
          removed += 1
        }
      }
      return removed
    },
  }
  const tick: ReminderTick = {
    source: {
      reminderCandidates: async () => candidates.map((c) => ({ ...c, lastReminderDay: reminded.filter((r) => r.startsWith(`${c.userId}@`)).map((r) => r.split('@')[1] ?? '').sort().at(-1) ?? c.lastReminderDay })),
      markReminded: async (userId, day) => {
        reminded.push(`${userId}@${day}`)
      },
      reminders,
    },
    raiser: {
      raise: async (input): Promise<NotificationRaiseOutput> => {
        raises.push(input)
        const results = answer(input)
        if (results instanceof Error) throw results
        return { results: [...results] }
      },
    },
    course: (pair) => (pair === 'it-de' ? COURSE : []),
    log: { warn: (message) => warnings.push(message), info: () => undefined },
    state: { cleanedDay: null },
  }
  return { tick, reminded, raises, rows, pending, warnings }
}

const one = (p: Progress = progress(), userId = 'u1'): readonly ReminderCandidate[] => [{ userId, progress: p, lastReminderDay: null }]

describe('runReminderTick', () => {
  it('raises one reminder to the learner, with the questions, where to open and until when', async () => {
    const f = fixture(one())
    await runReminderTick(f.tick, MON_EVENING)
    expect(f.raises).toHaveLength(1)
    const [raise] = f.raises
    expect(raise).toMatchObject({
      occurrenceKey: 'rem:u1:2026-03-09:0',
      recipients: [{ kind: 'user', userId: 'u1' }],
      title: 'È ora di esercitarsi',
      category: 'home',
      open: { app: 'language-practice', target: 'review:today' },
      notAfter: MON_EVENING.getTime() + REMINDER_KEEP_MS,
    })
    expect(raise?.body.startsWith('2 parole da ripassare. Ricordi che cosa significa «')).toBe(true)
    expect(raise?.translations).toBeUndefined()
    expect(raise?.content?.ask?.steps.map((s) => s.id)).toEqual(['s1', 's2'])
    expect(raise?.choices?.map((c) => c.id)).toEqual(['h1', 'tm'])
    expect(f.reminded).toEqual(['u1@2026-03-09'])
  })

  it('keeps which question was about which card, so an answer can come back', async () => {
    const f = fixture(one())
    await runReminderTick(f.tick, MON_EVENING)
    const row = f.rows.get('u1|rem:u1:2026-03-09:0')
    expect(row).toMatchObject({ userId: 'u1', pair: 'it-de', day: '2026-03-09', seq: 0, postponed: null, raisedAt: MON_EVENING.toISOString() })
    expect(row?.steps.map((s) => s.cardId).toSorted()).toEqual([HUND, KATZE])
    const asked = f.raises[0]?.content?.ask?.steps ?? []
    expect(row?.steps.map((s) => [s.step, s.correct])).toEqual(asked.map((s) => [s.id, s.correct]))
  })

  it('asks as many words as the learner set, and none at zero: the reminder is then plain, still with its buttons', async () => {
    const f = fixture(one(setGuessWords(progress(), 1, MON_EVENING)))
    await runReminderTick(f.tick, MON_EVENING)
    expect(f.raises[0]?.content?.ask?.steps).toHaveLength(1)
    const plain = fixture(one(setGuessWords(progress(), 0, MON_EVENING)))
    await runReminderTick(plain.tick, MON_EVENING)
    expect(plain.raises[0]?.content?.ask).toBeUndefined()
    expect(plain.raises[0]).toMatchObject({ body: '2 parole da ripassare' })
    expect(plain.raises[0]?.choices).toHaveLength(2)
    expect(plain.rows.get('u1|rem:u1:2026-03-09:0')?.steps).toEqual([])
  })

  it('does not raise twice on the same day, nor for a learner who practised today', async () => {
    const f = fixture(one())
    await runReminderTick(f.tick, MON_EVENING)
    await runReminderTick(f.tick, new Date(MON_EVENING.getTime() + 60_000))
    expect(f.raises).toHaveLength(1)
    const practised = fixture(one(finishLesson(progress(), 'l1', 1, new Date('2026-03-09T08:00:00.000Z'), 'UTC')))
    await runReminderTick(practised.tick, MON_EVENING)
    expect(practised.raises).toEqual([])
  })

  it('raises ONE reminder per learner per day across language pairs, counting the words of all of them', async () => {
    const f = fixture([
      { userId: 'u1', progress: progress(true, 'it-de', [HUND, KATZE]), lastReminderDay: null },
      { userId: 'u1', progress: progress(true, 'en-it', ['c']), lastReminderDay: null },
    ])
    await runReminderTick(f.tick, MON_EVENING)
    expect(f.raises).toHaveLength(1)
    expect(f.raises[0]?.body.startsWith('3 parole da ripassare')).toBe(true)
    expect(f.reminded).toEqual(['u1@2026-03-09'])
  })

  it('a learner who practised one pair today is not reminded about the other', async () => {
    const practised = finishLesson(progress(true, 'en-it'), 'l1', 1, new Date('2026-03-09T08:00:00.000Z'), 'UTC')
    const f = fixture([
      { userId: 'u1', progress: practised, lastReminderDay: null },
      { userId: 'u1', progress: progress(true, 'it-de'), lastReminderDay: null },
    ])
    await runReminderTick(f.tick, MON_EVENING)
    expect(f.raises).toEqual([])
  })
})

describe('what the centre answers', () => {
  it('a raise that failed, or was held back, leaves the day unmarked: the next tick raises again', async () => {
    for (const result of [
      { recipient: 0, status: 'failed', error: 'store down' },
      { recipient: 0, status: 'refused', reason: 'rate-limited', retryAfterMs: 1000 },
    ] satisfies NotificationRaiseResult[]) {
      const f = fixture(one(), () => [result])
      await runReminderTick(f.tick, MON_EVENING)
      expect(f.reminded).toEqual([])
      expect(f.rows.size).toBe(0)
      await runReminderTick(f.tick, new Date(MON_EVENING.getTime() + 60_000))
      expect(f.raises.map((r) => r.occurrenceKey)).toEqual(['rem:u1:2026-03-09:0', 'rem:u1:2026-03-09:0'])
    }
  })

  it('a reminder the centre already holds marks the day, and is not raised a third time', async () => {
    const f = fixture(one(), () => [{ recipient: 0, targetId: 't1', status: 'duplicate', deliveryId: 'd1' }])
    await runReminderTick(f.tick, MON_EVENING)
    await runReminderTick(f.tick, new Date(MON_EVENING.getTime() + 60_000))
    expect(f.raises).toHaveLength(1)
    expect(f.reminded).toEqual(['u1@2026-03-09'])
    // What the centre holds was made by an earlier call: its questions are not known here, so none is claimed.
    expect(f.rows.get('u1|rem:u1:2026-03-09:0')?.steps).toEqual([])
  })

  it('a duplicate never writes over the row of the raise that made it', async () => {
    const f = fixture(one())
    await runReminderTick(f.tick, MON_EVENING)
    const first = f.rows.get('u1|rem:u1:2026-03-09:0')
    f.reminded.length = 0
    const again = { ...f.tick, raiser: { raise: async (): Promise<NotificationRaiseOutput> => ({ results: [{ recipient: 0, status: 'duplicate', deliveryId: 'd1' }] }) } }
    await runReminderTick(again, new Date(MON_EVENING.getTime() + 60_000))
    expect(f.rows.get('u1|rem:u1:2026-03-09:0')).toEqual(first)
    expect(f.reminded).toEqual(['u1@2026-03-09'])
  })

  it('a learner with nowhere to be reached is marked for the day and said once', async () => {
    const f = fixture(one(), () => [{ recipient: 0, status: 'refused', reason: 'no-target' }])
    await runReminderTick(f.tick, MON_EVENING)
    await runReminderTick(f.tick, new Date(MON_EVENING.getTime() + 60_000))
    expect(f.raises).toHaveLength(1)
    expect(f.reminded).toEqual(['u1@2026-03-09'])
    expect(f.warnings).toHaveLength(1)
  })

  it('a content the centre refuses is raised again under the same key without it', async () => {
    const f = fixture(one(), (input) => (input.content === undefined ? queued(input) : [{ recipient: 0, status: 'refused', reason: 'content-refused', contentRefusal: { reason: 'bad-ask', detail: 'ask.steps.0.prompt' } }]))
    await runReminderTick(f.tick, MON_EVENING)
    expect(f.raises.map((r) => [r.occurrenceKey, r.content === undefined])).toEqual([
      ['rem:u1:2026-03-09:0', false],
      ['rem:u1:2026-03-09:0', true],
    ])
    expect(f.raises[1]?.choices).toHaveLength(2)
    expect(f.warnings.join(' ')).toContain('ask.steps.0.prompt')
    expect(f.rows.get('u1|rem:u1:2026-03-09:0')?.steps).toEqual([])
    expect(f.reminded).toEqual(['u1@2026-03-09'])
  })

  it('a hub that cannot raise does not break the tick: the others are served and the day stays unmarked', async () => {
    const f = fixture([...one(progress(), 'bad'), ...one(progress(), 'good')], (input) => (input.recipients[0]?.kind === 'user' && input.recipients[0].userId === 'bad' ? new Error('no such capability') : queued(input)))
    await expect(runReminderTick(f.tick, MON_EVENING)).resolves.toBeUndefined()
    expect(f.reminded).toEqual(['good@2026-03-09'])
    expect(f.warnings.join(' ')).toContain('no such capability')
  })
  it('says a hub without the capability once, with the server it needs, however many ticks pass', async () => {
    const f = fixture(one(), () => new Error('no provider for notification-send'))
    const tick = { ...f.tick, needs: '>=9.9.9' }
    await runReminderTick(tick, MON_EVENING)
    await runReminderTick(tick, new Date(MON_EVENING.getTime() + 60_000))
    expect(f.raises).toHaveLength(2)
    expect(f.reminded).toEqual([])
    expect(f.warnings).toHaveLength(1)
    expect(f.warnings[0]).toContain('no provider for notification-send')
    expect(f.warnings[0]).toContain('>=9.9.9')
  })
})

describe('a postponed reminder', () => {
  const HOUR_LATER = new Date('2026-03-09T20:12:00.000Z')
  const at = (dueAt: Date, pair = 'it-de'): Postponement => ({ userId: 'u1', kind: 'at', dueAt: dueAt.getTime(), seq: 0, pair })
  const reminded = (p: Progress = progress()): readonly ReminderCandidate[] => [{ userId: 'u1', progress: p, lastReminderDay: '2026-03-09' }]

  it('is raised when its time comes, under the next key, and then forgotten', async () => {
    const f = fixture(reminded(), queued, [at(new Date('2026-03-09T20:11:00.000Z'))])
    await runReminderTick(f.tick, new Date('2026-03-09T20:10:00.000Z'))
    expect(f.raises).toEqual([])
    await runReminderTick(f.tick, HOUR_LATER)
    expect(f.raises.map((r) => r.occurrenceKey)).toEqual(['rem:u1:2026-03-09:1'])
    expect(f.pending).toEqual([])
    expect(f.rows.get('u1|rem:u1:2026-03-09:1')).toMatchObject({ seq: 1 })
    await runReminderTick(f.tick, new Date(HOUR_LATER.getTime() + 60_000))
    expect(f.raises).toHaveLength(1)
  })

  it('is kept for the next tick when the raise fails', async () => {
    const f = fixture(reminded(), () => [{ recipient: 0, status: 'failed', error: 'store down' }], [at(new Date('2026-03-09T20:11:00.000Z'))])
    await runReminderTick(f.tick, HOUR_LATER)
    expect(f.pending).toHaveLength(1)
  })

  it('is dropped unsent when nothing is due any more, or reminders were turned off', async () => {
    const nothing = fixture(reminded(progress(true, 'it-de', [])), queued, [at(new Date('2026-03-09T20:11:00.000Z'))])
    await runReminderTick(nothing.tick, HOUR_LATER)
    expect(nothing.raises).toEqual([])
    expect(nothing.pending).toEqual([])
    const off = fixture([], queued, [at(new Date('2026-03-09T20:11:00.000Z'))])
    await runReminderTick(off.tick, HOUR_LATER)
    expect(off.raises).toEqual([])
    expect(off.pending).toEqual([])
  })

  it('for the morning is raised at 08:00 of the next day and counts as that day reminder', async () => {
    const f = fixture(reminded(), queued, [{ userId: 'u1', kind: 'morning', fromDay: '2026-03-09', seq: 0, pair: 'it-de' }])
    await runReminderTick(f.tick, new Date('2026-03-10T07:59:00.000Z'))
    expect(f.raises).toEqual([])
    await runReminderTick(f.tick, new Date('2026-03-10T08:00:00.000Z'))
    expect(f.raises.map((r) => r.occurrenceKey)).toEqual(['rem:u1:2026-03-10:1'])
    expect(f.reminded).toEqual(['u1@2026-03-10'])
    // The one of 19:00 that day is not raised on top of it.
    await runReminderTick(f.tick, new Date('2026-03-10T19:05:00.000Z'))
    expect(f.raises).toHaveLength(1)
  })
})

describe('the rows of old reminders', () => {
  it('are removed once they are older than three days, once a day', async () => {
    const f = fixture([])
    const row = (day: string): RaisedRow => ({ userId: 'u1', occurrenceKey: `rem:u1:${day}:0`, pair: 'it-de', day, raisedAt: `${day}T19:00:00.000Z`, seq: 0, steps: [], postponed: null })
    for (const day of ['2026-03-05', '2026-03-06', '2026-03-09']) await f.tick.source.reminders.putRaised(row(day))
    await runReminderTick(f.tick, MON_EVENING)
    expect([...f.rows.values()].map((r) => r.day)).toEqual(['2026-03-06', '2026-03-09'])
    expect(f.tick.state.cleanedDay).toBe('2026-03-09')
  })
})
