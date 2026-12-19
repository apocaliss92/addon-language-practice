import { describe, expect, it } from 'vitest'
import { makeReminderSink, reminderText } from '../reminder-text.js'
import { emptyProgress, setReminder, DEFAULT_REMINDER } from '../../shared/progress.js'

const NOW = new Date('2026-03-09T19:10:00.000Z')

describe('reminderText', () => {
  it('speaks the learner language, English when it has no catalog, and counts words right', () => {
    expect(reminderText('it', 3)).toEqual({ title: "È ora di esercitarsi", body: '3 parole da ripassare' })
    expect(reminderText('it', 1).body).toBe('1 parola da ripassare')
    expect(reminderText('en', 1).body).toBe('1 word is due for review')
    expect(reminderText('de', 2).title).toBe('Time to practise')
    expect(reminderText('it-IT', 0).body).toBe('Una breve lezione mantiene la tua serie')
  })
})

describe('makeReminderSink', () => {
  it('turns a reminder into the event payload in the language the learner saved', () => {
    const emitted: unknown[] = []
    const sink = makeReminderSink((payload) => emitted.push(payload))
    const progress = setReminder(emptyProgress('en-it', NOW), { ...DEFAULT_REMINDER, enabled: true, locale: 'it' }, NOW)
    sink.remind('u1', 2, progress)
    expect(emitted).toEqual([{ userId: 'u1', dueCount: 2, title: 'È ora di esercitarsi', body: '2 parole da ripassare' }])
  })

  it('falls back to English for progress saved before the locale existed', () => {
    const emitted: { title: string }[] = []
    const sink = makeReminderSink((payload) => emitted.push(payload))
    sink.remind('u1', 0, emptyProgress('en-it', NOW))
    expect(emitted[0]?.title).toBe('Time to practise')
  })
})
