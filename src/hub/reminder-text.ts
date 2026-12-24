import type { NotificationContentDraft, NotificationRaiseChoice } from '@dominevo/types'
import type { Progress } from '../shared/progress.js'
import type { QuizStep, QuizStepKind } from './reminder-quiz.js'
import type { ReminderSink } from './reminders.js'

export interface ReminderMessage {
  readonly title: string
  readonly body: string
}

export interface ReminderPayload extends ReminderMessage {
  readonly userId: string
  readonly dueCount: number
}

/** The two ways a reminder can be sent again later: the ids of its buttons, and what an answer names. */
export const POSTPONE_CHOICES = { hour: 'h1', morning: 'tm' } as const
export type PostponeChoice = (typeof POSTPONE_CHOICES)[keyof typeof POSTPONE_CHOICES]

export function isPostponeChoice(id: string): id is PostponeChoice {
  return id === POSTPONE_CHOICES.hour || id === POSTPONE_CHOICES.morning
}

interface Texts {
  readonly title: string
  readonly due: (n: number) => string
  readonly none: string
  /** The body after the due line: the first word asked, for a phone that shows no question. */
  readonly first: (word: string) => string
  readonly prompts: Readonly<Record<QuizStepKind, string>>
  readonly progress: (i: number, n: number) => string
  readonly next: string
  readonly finish: string
  /** The end title for `right` answers out of `n`. */
  readonly end: (right: number, n: number) => string
  readonly open: string
  readonly postpone: Readonly<Record<PostponeChoice, string>>
  /** The learned language, by its code. */
  readonly languages: Readonly<Record<string, string>>
}

const ENGLISH: Texts = {
  title: 'Time to practise',
  due: (n) => (n === 1 ? '1 word is due for review' : `${n} words are due for review`),
  none: 'A short lesson keeps your streak going',
  first: (word) => `Do you remember what “${word}” means? Tap to review.`,
  prompts: { word: 'What does it mean?', sentence: 'Which word is missing?' },
  progress: (i, n) => `${i} of ${n}`,
  next: 'Next',
  finish: 'Finish',
  end: (right, n) => (right === n ? (n === 1 ? 'Right!' : 'All right!') : right === 0 ? (n === 1 ? 'Not this time: you will see it again' : 'None right: you will see them again') : `${right} of ${n} right`),
  open: 'Continue the review',
  postpone: { h1: 'In 1 hour', tm: 'Tomorrow morning' },
  languages: { de: 'German', it: 'Italian', en: 'English', nl: 'Dutch' },
}

const TEXTS: Readonly<Record<string, Texts>> = {
  en: ENGLISH,
  it: {
    title: 'È ora di esercitarsi',
    due: (n) => (n === 1 ? '1 parola da ripassare' : `${n} parole da ripassare`),
    none: 'Una breve lezione mantiene la tua serie',
    first: (word) => `Ricordi che cosa significa «${word}»? Tocca per ripassare.`,
    prompts: { word: 'Che cosa significa?', sentence: 'Quale parola manca?' },
    progress: (i, n) => `${i} di ${n}`,
    next: 'Avanti',
    finish: 'Fine',
    end: (right, n) => (right === n ? (n === 1 ? 'Giusta!' : 'Tutte giuste!') : right === 0 ? (n === 1 ? 'Non questa volta: la rivedrai presto' : 'Nessuna giusta: le rivedrai presto') : `${right} su ${n} giuste`),
    open: 'Continua il ripasso',
    postpone: { h1: 'Tra 1 ora', tm: 'Domani mattina' },
    languages: { de: 'Tedesco', it: 'Italiano', en: 'Inglese', nl: 'Olandese' },
  },
}

const textsFor = (locale: string | undefined): Texts => TEXTS[(locale ?? 'en').split('-')[0] ?? 'en'] ?? ENGLISH

/** The reminder in the learner's language (`it-IT` reads as `it`); a language with no text reads English. */
export function reminderText(locale: string | undefined, dueCount: number): ReminderMessage {
  const texts = textsFor(locale)
  return { title: texts.title, body: dueCount > 0 ? texts.due(dueCount) : texts.none }
}

export interface ReminderNoticeInput {
  /** The words due in every pair of the learner. */
  readonly dueCount: number
  /** The questions (`quizSteps`); none for a plain reminder. */
  readonly steps: readonly QuizStep[]
  /** The learned language of the pair that fired, by its code. */
  readonly learned: string
}

/** A reminder as it is raised: words that stand alone, what the expanded notification shows, and the buttons that send it again later. */
export interface ReminderNotice extends ReminderMessage {
  readonly content: NotificationContentDraft
  readonly choices: readonly NotificationRaiseChoice[]
}

/**
 * The whole reminder in the learner's language. Title and body are complete without anything else: a phone that
 * shows neither the questions nor the buttons shows only those, so the body names the first word asked.
 */
export function reminderNotice(locale: string | undefined, { dueCount, steps, learned }: ReminderNoticeInput): ReminderNotice {
  const texts = textsFor(locale)
  const plain = reminderText(locale, dueCount)
  const [first] = steps
  const total = steps.length
  const ask: NotificationContentDraft['ask'] =
    first === undefined
      ? undefined
      : {
          kind: 'pick-one',
          steps: steps.map((step, i) => ({
            id: step.step,
            prompt: texts.prompts[step.kind],
            subject: step.subject,
            progress: texts.progress(i + 1, total),
            choices: step.choices.map((choice) => ({ id: choice.id, text: choice.text })),
            correct: step.correct,
            ...(step.reveal === undefined ? {} : { reveal: step.reveal }),
          })),
          labels: { next: texts.next, finish: texts.finish },
          end: { titles: Array.from({ length: total + 1 }, (_, right) => texts.end(right, total)), open: texts.open },
        }
  return {
    title: plain.title,
    body: first === undefined ? plain.body : `${plain.body}. ${texts.first(first.subject)}`,
    content: {
      tree: { kind: 'column', children: [{ kind: 'text', bind: 'practice.due' }, { kind: 'text', bind: 'practice.course' }] },
      data: { records: { practice: { due: { t: 'text', v: plain.body }, course: { t: 'text', v: texts.languages[learned] ?? learned } } }, collections: {} },
      ...(ask === undefined ? {} : { ask }),
    },
    choices: [
      { id: POSTPONE_CHOICES.hour, label: texts.postpone.h1, icon: 'snooze' },
      { id: POSTPONE_CHOICES.morning, label: texts.postpone.tm, icon: 'snooze' },
    ],
  }
}

/** The tick's sink: builds the event payload in the language the learner saved with the reminder, and hands it on. */
export function makeReminderSink(emit: (payload: ReminderPayload) => void): ReminderSink {
  return {
    remind: (userId: string, dueCount: number, progress: Progress): void => {
      emit({ userId, dueCount, ...reminderText(progress.reminder.locale, dueCount) })
    },
  }
}
