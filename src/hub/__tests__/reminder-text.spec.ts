import { describe, expect, it } from 'vitest'
import { reminderText } from '../reminder-text.js'

describe('reminderText', () => {
  it('speaks the learner language, English when it has no catalog, and counts words right', () => {
    expect(reminderText('it', 3)).toEqual({ title: "È ora di esercitarsi", body: '3 parole da ripassare' })
    expect(reminderText('it', 1).body).toBe('1 parola da ripassare')
    expect(reminderText('en', 1).body).toBe('1 word is due for review')
    expect(reminderText('de', 2).title).toBe('Time to practise')
    expect(reminderText('it-IT', 0).body).toBe('Una breve lezione mantiene la tua serie')
    // Progress saved before the locale existed has none.
    expect(reminderText(undefined, 0).title).toBe('Time to practise')
  })
})
