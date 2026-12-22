import { describe, expect, it } from 'vitest'
import { runReminderTick, type ReminderSink, type ReminderSource } from '../reminders.js'
import { addWords, emptyProgress, setReminder } from '../../shared/progress.js'
import { finishLesson } from '../../shared/__tests__/fixtures.js'

const MON_EVENING = new Date('2026-03-09T19:10:00.000Z')
const progress = (enabled = true, pair = 'en-it', words = ['w1', 'w2']) =>
  setReminder(addWords(emptyProgress(pair, MON_EVENING), words.map((id) => ({ id })), MON_EVENING), { enabled, time: '19:00', days: [1], timeZone: 'UTC' }, MON_EVENING)

function fixture(candidates: Awaited<ReturnType<ReminderSource['reminderCandidates']>>) {
  const reminded: string[] = []
  const sent: { userId: string; dueCount: number }[] = []
  const source: ReminderSource = {
    reminderCandidates: async () => candidates,
    markReminded: async (userId, day) => {
      reminded.push(`${userId}@${day}`)
    },
  }
  const sink: ReminderSink = { remind: (userId, dueCount) => sent.push({ userId, dueCount }) }
  return { source, sink, reminded, sent }
}

describe('runReminderTick', () => {
  it('sends one reminder carrying the number of words due, and records the day', async () => {
    const f = fixture([{ userId: 'u1', progress: progress(), lastReminderDay: null }])
    await runReminderTick(f.source, f.sink, MON_EVENING)
    expect(f.sent).toEqual([{ userId: 'u1', dueCount: 2 }])
    expect(f.reminded).toEqual(['u1@2026-03-09'])
  })

  it('does not send twice on the same day', async () => {
    const f = fixture([{ userId: 'u1', progress: progress(), lastReminderDay: '2026-03-09' }])
    await runReminderTick(f.source, f.sink, MON_EVENING)
    expect(f.sent).toEqual([])
  })

  it('skips a learner who already practised today', async () => {
    const practised = finishLesson(progress(), 'l1', 1, new Date('2026-03-09T08:00:00.000Z'), 'UTC')
    const f = fixture([{ userId: 'u1', progress: practised, lastReminderDay: null }])
    await runReminderTick(f.source, f.sink, MON_EVENING)
    expect(f.sent).toEqual([])
  })

  it('sends ONE reminder per learner per day across language pairs, counting the words of all of them', async () => {
    const f = fixture([
      { userId: 'u1', progress: progress(true, 'en-it', ['a', 'b']), lastReminderDay: null },
      { userId: 'u1', progress: progress(true, 'de-it', ['c']), lastReminderDay: null },
    ])
    await runReminderTick(f.source, f.sink, MON_EVENING)
    expect(f.sent).toEqual([{ userId: 'u1', dueCount: 3 }])
    expect(f.reminded).toEqual(['u1@2026-03-09'])
  })

  it('a learner who practised one pair today is not reminded about the other', async () => {
    const practised = finishLesson(progress(true, 'en-it'), 'l1', 1, new Date('2026-03-09T08:00:00.000Z'), 'UTC')
    const f = fixture([
      { userId: 'u1', progress: practised, lastReminderDay: null },
      { userId: 'u1', progress: progress(true, 'de-it'), lastReminderDay: null },
    ])
    await runReminderTick(f.source, f.sink, MON_EVENING)
    expect(f.sent).toEqual([])
  })

  it('one learner failing to be reminded does not stop the others, and is not recorded as sent', async () => {
    const f = fixture([
      { userId: 'bad', progress: progress(), lastReminderDay: null },
      { userId: 'good', progress: progress(), lastReminderDay: null },
    ])
    const sink: ReminderSink = {
      remind: (userId, dueCount) => {
        if (userId === 'bad') throw new Error('bus down')
        f.sent.push({ userId, dueCount })
      },
    }
    await runReminderTick(f.source, sink, MON_EVENING)
    expect(f.sent.map((s) => s.userId)).toEqual(['good'])
    expect(f.reminded).toEqual(['good@2026-03-09'])
  })
})
