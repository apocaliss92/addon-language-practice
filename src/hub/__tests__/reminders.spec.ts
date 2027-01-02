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
/** The reminder that was tapped, unless a spec says another. */
const TAPPED = 'rem:u1:2026-03-09:0'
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
  const infos: string[] = []
  /** The learner each warning names. */
  const warnedOf: unknown[] = []
  const reminders: ReminderRows = {
    raised: async (userId, occurrenceKey) => rows.get(`${userId}|${occurrenceKey}`) ?? null,
    putRaised: async (row) => {
      rows.set(`${row.userId}|${row.occurrenceKey}`, row)
    },
    postponements: async () => [...pending],
    clearPostponement: async ({ userId, tappedKey }) => {
      for (let i = pending.length - 1; i >= 0; i -= 1) if (pending[i]?.userId === userId && pending[i]?.tappedKey === tappedKey) pending.splice(i, 1)
    },
    dropRaisedBefore: async (day) => {
      let removed = 0
      for (const [key, row] of rows) {
        if (row.raisedAt < day) {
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
      inReminderQueue: (_userId, work) => work(),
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
    log: {
      warn: (message, extras) => {
        warnings.push(message)
        warnedOf.push(extras?.meta['userId'])
      },
      info: (message, extras) => void infos.push(`${extras?.meta['userId']}: ${message}`),
    },
    state: { cleanedDay: null },
  }
  return { tick, reminded, raises, rows, pending, warnings, infos, warnedOf }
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
      open: { app: 'language-practice', target: 'review:today@it-de' },
      notAfter: MON_EVENING.getTime() + REMINDER_KEEP_MS,
    })
    expect(raise?.body.startsWith('Tedesco · 2 parole da ripassare. Ricordi che cosa significa «')).toBe(true)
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
    expect(plain.raises[0]).toMatchObject({ body: 'Tedesco · 2 parole da ripassare' })
    expect(plain.raises[0]?.choices).toHaveLength(2)
    expect(plain.rows.get('u1|rem:u1:2026-03-09:0')?.steps).toEqual([])
  })

  it('offers no button to send it again when no word is due, since it would not be', async () => {
    const f = fixture(one(progress(true, 'it-de', [])))
    await runReminderTick(f.tick, MON_EVENING)
    expect(f.raises).toHaveLength(1)
    // The centre refuses an empty list: there is none at all.
    expect(f.raises[0]).not.toHaveProperty('choices')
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

  it('raises ONE reminder per learner per day across language pairs, counting the words of all of them under no one language', async () => {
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
      { recipient: 0, status: 'refused', reason: 'rate-limited' },
    ] satisfies NotificationRaiseResult[]) {
      const f = fixture(one(), () => [result])
      await runReminderTick(f.tick, MON_EVENING)
      expect(f.reminded).toEqual([])
      await runReminderTick(f.tick, new Date(MON_EVENING.getTime() + 60_000))
      expect(f.raises.map((r) => r.occurrenceKey)).toEqual(['rem:u1:2026-03-09:0', 'rem:u1:2026-03-09:0'])
    }
  })

  it('says a raise that keeps failing once, a new reason too, and once that it is over', async () => {
    const minute = (n: number): Date => new Date(MON_EVENING.getTime() + n * 60_000)
    let error = 'store down'
    const f = fixture(one(), (input) => (error === '' ? queued(input) : [{ recipient: 0, status: 'failed', error }]))
    for (const n of [0, 1, 2]) await runReminderTick(f.tick, minute(n))
    expect(f.warnings).toHaveLength(1)
    expect(f.warnings[0]).toContain('store down')
    error = 'catalogue unreadable'
    for (const n of [3, 4]) await runReminderTick(f.tick, minute(n))
    expect(f.warnings).toHaveLength(2)
    expect(f.infos).toEqual([])
    error = ''
    for (const n of [5, 6]) await runReminderTick(f.tick, minute(n))
    expect(f.infos).toEqual(['u1: a reminder that could not be raised before is raised now'])
    expect(f.warnings).toHaveLength(2)
    // The reminder of the next day that fails is another one: it is said again.
    error = 'store down'
    await runReminderTick(f.tick, new Date('2026-03-10T19:10:00.000Z'))
    expect(f.warnings).toHaveLength(3)
  })

  it('a reminder the centre already holds marks the day, and is not raised a third time', async () => {
    const f = fixture(one(), () => [{ recipient: 0, targetId: 't1', status: 'duplicate', deliveryId: 'd1' }])
    await runReminderTick(f.tick, MON_EVENING)
    await runReminderTick(f.tick, new Date(MON_EVENING.getTime() + 60_000))
    expect(f.raises).toHaveLength(1)
    expect(f.reminded).toEqual(['u1@2026-03-09'])
    // The answer to the call that made it was lost: what it asked is on the row, so its answers count.
    expect(f.rows.get('u1|rem:u1:2026-03-09:0')?.steps.map((s) => s.step)).toEqual(['s1', 's2'])
  })

  it('knows the questions of a reminder before the centre has it, so no answer finds an empty row', async () => {
    const f = fixture(one())
    const held: number[] = []
    const raiser = { raise: async (input: NotificationRaiseInput): Promise<NotificationRaiseOutput> => {
      held.push(f.rows.get(`u1|${input.occurrenceKey}`)?.steps.length ?? -1)
      return { results: [{ recipient: 0, targetId: 't1', status: 'queued', deliveryId: 'd1' }] }
    } }
    await runReminderTick({ ...f.tick, raiser }, MON_EVENING)
    expect(held).toEqual([2])
  })

  it('asks the same again when the first call was cut off, even if other words are due by then', async () => {
    let calls = 0
    // The centre took the first call, and its answer never came back.
    const cutOff: Answer = () => ((calls += 1) === 1 ? new Error('timeout') : [{ recipient: 0, status: 'duplicate', deliveryId: 'd1' }])
    const candidates: ReminderCandidate[] = [{ userId: 'u1', progress: progress(true, 'it-de', [HUND]), lastReminderDay: null }]
    const f = fixture(candidates, cutOff)
    await runReminderTick(f.tick, MON_EVENING)
    candidates[0] = { userId: 'u1', progress: progress(true, 'it-de', ['stuhl:recognise', 'tisch:recognise', KATZE]), lastReminderDay: null }
    const later = { ...f.tick, source: { ...f.tick.source, reminderCandidates: async () => candidates } }
    await runReminderTick(later, new Date(MON_EVENING.getTime() + 60_000))
    expect(f.raises).toHaveLength(2)
    expect(f.raises[1]?.content?.ask?.steps).toEqual(f.raises[0]?.content?.ask?.steps)
    expect(f.rows.get('u1|rem:u1:2026-03-09:0')?.steps.map((s) => s.cardId)).toEqual([HUND])
  })

  it('waits as long as the centre says before raising again, and the other learners do not wait', async () => {
    const wait = 10 * 60_000
    const f = fixture([...one(progress(), 'held'), ...one(progress(), 'free')], (input) => (input.recipients[0]?.kind === 'user' && input.recipients[0].userId === 'held' ? [{ recipient: 0, status: 'refused', reason: 'rate-limited', retryAfterMs: wait }] : queued(input)))
    const raisedTo = (): readonly string[] => f.raises.map((r) => r.occurrenceKey.split(':')[1] ?? '')
    await runReminderTick(f.tick, MON_EVENING)
    expect(raisedTo()).toEqual(['held', 'free'])
    await runReminderTick(f.tick, new Date(MON_EVENING.getTime() + wait - 1))
    expect(raisedTo()).toEqual(['held', 'free'])
    await runReminderTick(f.tick, new Date(MON_EVENING.getTime() + wait))
    expect(raisedTo()).toEqual(['held', 'free', 'held'])
    expect(f.reminded).toEqual(['free@2026-03-09'])
  })

  it('names the learner by id on every line about one', async () => {
    const answers: readonly Answer[] = [
      () => [{ recipient: 0, status: 'refused', reason: 'no-target' }],
      () => [{ recipient: 0, status: 'refused', reason: 'too-late' }],
      () => [{ recipient: 0, status: 'refused', reason: 'rate-limited', retryAfterMs: 1000 }],
      () => new Error('no provider'),
      (input) => (input.content === undefined ? queued(input) : [{ recipient: 0, status: 'refused', reason: 'content-refused' }]),
    ]
    for (const answer of answers) {
      const f = fixture(one(), answer)
      await runReminderTick(f.tick, MON_EVENING)
      expect(f.warnedOf).toEqual(['u1'])
    }
    const long = 'u'.repeat(200)
    const f = fixture(one(progress(), long))
    await runReminderTick(f.tick, MON_EVENING)
    expect(f.warnedOf).toEqual([long])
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
    let up = false
    const f = fixture(one(), (input) => (up ? queued(input) : new Error('No procedure found on path "notificationSend.raise"')))
    const tick = { ...f.tick, needs: '>=9.9.9' }
    await runReminderTick(tick, MON_EVENING)
    await runReminderTick(tick, new Date(MON_EVENING.getTime() + 60_000))
    expect(f.raises).toHaveLength(2)
    expect(f.reminded).toEqual([])
    expect(f.warnings).toHaveLength(1)
    expect(f.warnings[0]).toContain('No procedure found')
    expect(f.warnings[0]).toContain('>=9.9.9')
    up = true
    await runReminderTick(tick, new Date(MON_EVENING.getTime() + 120_000))
    expect(f.infos).toHaveLength(1)
  })

  it('does not blame the server version for any other error', async () => {
    for (const message of ['no provider registered for cap "notification-send"', 'timeout after 30000 ms']) {
      const f = fixture(one(), () => new Error(message))
      await runReminderTick({ ...f.tick, needs: '>=9.9.9' }, MON_EVENING)
      expect(f.warnings).toHaveLength(1)
      expect(f.warnings[0]).toContain(message)
      expect(f.warnings[0]).not.toContain('9.9.9')
    }
  })
})

describe('a postponed reminder', () => {
  const HOUR_LATER = new Date('2026-03-09T20:12:00.000Z')
  const at = (dueAt: Date, pair = 'it-de'): Postponement => ({ userId: 'u1', kind: 'at', dueAt: dueAt.getTime(), seq: 0, pair, tappedKey: TAPPED })
  const reminded = (p: Progress = progress()): readonly ReminderCandidate[] => [{ userId: 'u1', progress: p, lastReminderDay: '2026-03-09' }]

  it('is raised when its time comes, under the key of the tapped one, and then forgotten', async () => {
    const f = fixture(reminded(), queued, [at(new Date('2026-03-09T20:11:00.000Z'))])
    await runReminderTick(f.tick, new Date('2026-03-09T20:10:00.000Z'))
    expect(f.raises).toEqual([])
    await runReminderTick(f.tick, HOUR_LATER)
    expect(f.raises.map((r) => r.occurrenceKey)).toEqual(['rem:u1:2026-03-09:0:p1'])
    expect(f.pending).toEqual([])
    expect(f.rows.get('u1|rem:u1:2026-03-09:0:p1')).toMatchObject({ seq: 1 })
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
    expect(nothing.infos).toEqual(['u1: a postponed reminder is dropped (no word is due any more)'])
    const off = fixture([], queued, [at(new Date('2026-03-09T20:11:00.000Z'))])
    await runReminderTick(off.tick, HOUR_LATER)
    expect(off.raises).toEqual([])
    expect(off.pending).toEqual([])
    expect(off.infos).toEqual(['u1: a postponed reminder is dropped (the reminder of its language is off)'])
  })

  it('says why when it is dropped because it cannot be delivered', async () => {
    for (const [reason, why] of [['no-target', 'no device takes notifications'], ['too-late', 'the notification centre refused it']] as const) {
      const f = fixture(reminded(), () => [{ recipient: 0, status: 'refused', reason }], [at(new Date('2026-03-09T20:11:00.000Z'))])
      await runReminderTick(f.tick, HOUR_LATER)
      expect(f.pending).toEqual([])
      expect(f.infos).toEqual([`u1: a postponed reminder is dropped (${why})`])
    }
  })

  it('for the morning is raised at 08:00 of the next day and counts as that day reminder', async () => {
    const f = fixture(reminded(), queued, [{ userId: 'u1', kind: 'morning', fromDay: '2026-03-09', seq: 0, pair: 'it-de', tappedKey: TAPPED }])
    await runReminderTick(f.tick, new Date('2026-03-10T07:59:00.000Z'))
    expect(f.raises).toEqual([])
    await runReminderTick(f.tick, new Date('2026-03-10T08:00:00.000Z'))
    expect(f.raises.map((r) => r.occurrenceKey)).toEqual(['rem:u1:2026-03-09:0:p1'])
    expect(f.reminded).toEqual(['u1@2026-03-10'])
    // The one of 19:00 that day is not raised on top of it.
    await runReminderTick(f.tick, new Date('2026-03-10T19:05:00.000Z'))
    expect(f.raises).toHaveLength(1)
  })
})

describe('a postponed reminder and the one of the day', () => {
  const daily = (time: string): Progress => {
    const base = progress()
    return setReminder(base, { ...base.reminder, time }, MON_EVENING)
  }
  const learner = (time: string, lastReminderDay = '2026-03-09'): readonly ReminderCandidate[] => [{ userId: 'u1', progress: daily(time), lastReminderDay }]
  const morning: Postponement = { userId: 'u1', kind: 'morning', fromDay: '2026-03-09', seq: 0, pair: 'it-de', tappedKey: TAPPED }
  const inOneHour = (tapped: string, tappedKey = TAPPED): Postponement => ({ userId: 'u1', kind: 'at', dueAt: new Date(tapped).getTime() + 3_600_000, seq: 0, pair: 'it-de', tappedKey })
  const keys = (f: ReturnType<typeof fixture>): readonly string[] => f.raises.map((r) => r.occurrenceKey)

  it('"tomorrow morning" takes the place of a daily reminder set before 08:00: one that morning, not two', async () => {
    const f = fixture(learner('07:30'), queued, [morning])
    await runReminderTick(f.tick, new Date('2026-03-10T07:30:00.000Z'))
    expect(keys(f)).toEqual([])
    await runReminderTick(f.tick, new Date('2026-03-10T08:00:00.000Z'))
    await runReminderTick(f.tick, new Date('2026-03-10T08:01:00.000Z'))
    expect(keys(f)).toEqual(['rem:u1:2026-03-09:0:p1'])
    // The day after has its own again.
    await runReminderTick(f.tick, new Date('2026-03-11T07:30:00.000Z'))
    expect(keys(f)).toEqual(['rem:u1:2026-03-09:0:p1', 'rem:u1:2026-03-11:0'])
  })

  it('"tomorrow morning" that is stored after the daily one of that morning went is dropped', async () => {
    const f = fixture(learner('07:30', '2026-03-10'), queued, [morning])
    await runReminderTick(f.tick, new Date('2026-03-10T08:00:00.000Z'))
    expect(keys(f)).toEqual([])
    expect(f.pending).toEqual([])
    expect(f.infos).toEqual(['u1: a postponed reminder is dropped (the reminder of a later day went first)'])
  })

  it('the daily one goes after all when the postponed one is dropped with nothing sent', async () => {
    const base = setReminder(emptyProgress('it-de', MON_EVENING), daily('07:30').reminder, MON_EVENING)
    const f = fixture([{ userId: 'u1', progress: base, lastReminderDay: '2026-03-09' }], queued, [morning])
    await runReminderTick(f.tick, new Date('2026-03-10T08:00:00.000Z'))
    expect(keys(f)).toEqual(['rem:u1:2026-03-10:0'])
  })

  it('a postponed one that could not be raised yet still holds the place of the daily one', async () => {
    const f = fixture(learner('07:30'), () => [{ recipient: 0, status: 'failed', error: 'store down' }], [morning])
    await runReminderTick(f.tick, new Date('2026-03-10T08:00:00.000Z'))
    expect(keys(f)).toEqual(['rem:u1:2026-03-09:0:p1'])
    expect(f.pending).toHaveLength(1)
  })

  it('"in 1 hour" tapped the day after, due past the daily time, takes its place too', async () => {
    const f = fixture(learner('19:00'), queued, [inOneHour('2026-03-10T18:30:00.000Z')])
    await runReminderTick(f.tick, new Date('2026-03-10T19:00:00.000Z'))
    expect(keys(f)).toEqual([])
    await runReminderTick(f.tick, new Date('2026-03-10T19:30:00.000Z'))
    await runReminderTick(f.tick, new Date('2026-03-10T19:31:00.000Z'))
    expect(keys(f)).toEqual(['rem:u1:2026-03-09:0:p1'])
  })

  it('by decision, "in 1 hour" tapped late arrives after midnight and the daily one of the next evening still goes', async () => {
    const f = fixture(learner('19:00'), queued, [inOneHour('2026-03-09T23:30:00.000Z')])
    await runReminderTick(f.tick, new Date('2026-03-10T00:30:00.000Z'))
    // It is the reminder of the evening it was asked for, so the new day is not marked.
    expect(keys(f)).toEqual(['rem:u1:2026-03-09:0:p1'])
    expect(f.reminded).toEqual([])
    await runReminderTick(f.tick, new Date('2026-03-10T19:00:00.000Z'))
    expect(keys(f)).toEqual(['rem:u1:2026-03-09:0:p1', 'rem:u1:2026-03-10:0'])
    // "In 1 hour" on that one is a new reminder too, not one the centre already has.
    f.pending.push(inOneHour('2026-03-10T19:05:00.000Z', 'rem:u1:2026-03-10:0'))
    await runReminderTick(f.tick, new Date('2026-03-10T20:05:00.000Z'))
    expect(keys(f)).toEqual(['rem:u1:2026-03-09:0:p1', 'rem:u1:2026-03-10:0', 'rem:u1:2026-03-10:0:p1'])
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
