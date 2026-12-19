import type { Progress } from '../shared/progress.js'
import type { ReminderSink } from './reminders.js'

export interface ReminderMessage {
  readonly title: string
  readonly body: string
}

export interface ReminderPayload extends ReminderMessage {
  readonly userId: string
  readonly dueCount: number
}

interface Texts {
  readonly title: string
  readonly due: (n: number) => string
  readonly none: string
}

const ENGLISH: Texts = {
  title: 'Time to practise',
  due: (n) => (n === 1 ? '1 word is due for review' : `${n} words are due for review`),
  none: 'A short lesson keeps your streak going',
}

const TEXTS: Readonly<Record<string, Texts>> = {
  en: ENGLISH,
  it: {
    title: 'È ora di esercitarsi',
    due: (n) => (n === 1 ? '1 parola da ripassare' : `${n} parole da ripassare`),
    none: 'Una breve lezione mantiene la tua serie',
  },
}

/** The reminder in the learner's language (`it-IT` reads as `it`); a language with no text reads English. */
export function reminderText(locale: string | undefined, dueCount: number): ReminderMessage {
  const texts = TEXTS[(locale ?? 'en').split('-')[0] ?? 'en'] ?? ENGLISH
  return { title: texts.title, body: dueCount > 0 ? texts.due(dueCount) : texts.none }
}

/** The tick's sink: builds the event payload in the language the learner saved with the reminder, and hands it on. */
export function makeReminderSink(emit: (payload: ReminderPayload) => void): ReminderSink {
  return {
    remind: (userId: string, dueCount: number, progress: Progress): void => {
      emit({ userId, dueCount, ...reminderText(progress.reminder.locale, dueCount) })
    },
  }
}
