/**
 * What the learner answered inside a study reminder, as the notification centre hands it over: a guessed word or
 * sentence (`step`), or one of the two "later" buttons (`choice`). The hand-over is at least once, so every answer
 * is applied once whatever the number of calls, and everything it needs is read from the store: nothing is in memory.
 */
import { NOTIFICATION_ANSWERS_CALLER, type NotificationAnswerDeliverInput, type NotificationAnswerDeliverOutput } from '@dominevo/types'
import type { NotificationReview } from '../shared/notification-review.js'
import { DEFAULT_REMINDER, type Progress } from '../shared/progress.js'
import type { NotificationReviewOutcome } from './progress-store.js'
import { HOUR_MS, reminderDay, type Postponement, type RaisedRow, type RaisedStep, type ReminderLedger } from './reminder-ledger.js'
import { isPostponeChoice, POSTPONE_CHOICES, type PostponeChoice } from './reminder-text.js'

/** The part of the progress store an answer needs. */
export interface AnswerStore {
  get(userId: string, pair: string): Promise<Progress | null>
  reviewFromNotification(userId: string, pair: string, answerId: string, review: NotificationReview): Promise<NotificationReviewOutcome>
  /** One piece of work at a time on the reminder rows of a learner. */
  inReminderQueue<T>(userId: string, work: () => Promise<T>): Promise<T>
}

/** Says why a postponed reminder will not come. */
export interface AnswerLog {
  info(message: string, extras: { readonly meta: { readonly userId: string } }): void
}

export interface AnswerDeps {
  readonly log: AnswerLog
  readonly store: AnswerStore
  readonly ledger: Pick<ReminderLedger, 'raised' | 'putRaised' | 'postpone'>
}

/** The caller stamp the transport put on a hand-over, or null: read off the input, where the generated router leaves it. */
export function callerOf(input: object): string | null {
  const raw: unknown = Reflect.get(input, 'callerAddonId')
  return typeof raw === 'string' && raw.length > 0 ? raw : null
}

const ACCEPTED: NotificationAnswerDeliverOutput = { status: 'accepted' }
const ignored = (reason: string): NotificationAnswerDeliverOutput => ({ status: 'ignored', reason })

async function stepAnswered(deps: AnswerDeps, row: RaisedRow, input: NotificationAnswerDeliverInput): Promise<NotificationAnswerDeliverOutput> {
  const step = row.steps.find((s) => s.step === input.stepId)
  if (step === undefined) return ignored('unknown-step')
  if (step.applied === input.answerId) return ACCEPTED
  if (step.applied !== undefined) return ignored('already-answered')
  const right = input.correct ?? input.choiceId === step.correct
  // The wrong pick of a sentence is shown again in the mistakes.
  const shown = step.kind === 'sentence' ? step.choices.find((c) => c.id === input.choiceId)?.text : undefined
  const review: NotificationReview = {
    kind: step.kind,
    cardId: step.cardId,
    ...(step.lessonId === undefined ? {} : { lessonId: step.lessonId }),
    right,
    askedAt: new Date(row.raisedAt),
    ...(shown === undefined ? {} : { shown }),
    at: new Date(input.answeredAt),
  }
  // A store failure throws from here: the centre hands the answer over again.
  const outcome = await deps.store.reviewFromNotification(row.userId, row.pair, input.answerId, review)
  if (outcome !== 'applied') return ignored(outcome)
  const marked: readonly RaisedStep[] = row.steps.map((s) => (s.step === step.step ? { ...s, applied: input.answerId } : s))
  await deps.ledger.putRaised({ ...row, steps: [...marked] })
  return ACCEPTED
}

async function postponementFor(deps: AnswerDeps, row: RaisedRow, choice: PostponeChoice, answeredAt: number): Promise<Postponement> {
  const again = { userId: row.userId, seq: row.seq, pair: row.pair, tappedKey: row.occurrenceKey }
  if (choice === POSTPONE_CHOICES.hour) return { ...again, kind: 'at', dueAt: answeredAt + HOUR_MS }
  const clock = (await deps.store.get(row.userId, row.pair))?.reminder ?? DEFAULT_REMINDER
  // A tap in the night is still of the evening before, so its morning is the coming one.
  return { ...again, kind: 'morning', fromDay: reminderDay(new Date(answeredAt), clock) }
}

async function choiceTapped(deps: AnswerDeps, row: RaisedRow, input: NotificationAnswerDeliverInput): Promise<NotificationAnswerDeliverOutput> {
  if (!isPostponeChoice(input.choiceId)) return ignored('unknown-choice')
  if (row.postponed?.answerId === input.answerId) return ACCEPTED
  // One choice per reminder stands: the first one tapped.
  if (row.postponed !== null) return ignored('already-postponed')
  // The time is counted from the tap, not from this call: a hand-over that comes late is due at the next tick.
  const replaced = await deps.ledger.postpone(await postponementFor(deps, row, input.choiceId, input.answeredAt))
  if (replaced !== null) deps.log.info('a postponed reminder is dropped (another one was postponed after it)', { meta: { userId: row.userId } })
  await deps.ledger.putRaised({ ...row, postponed: { choice: input.choiceId, answerId: input.answerId, at: input.answeredAt } })
  return ACCEPTED
}

/**
 * One answer. `accepted` and `ignored` are both final; a throw is handed over again. `caller` is the transport's
 * stamp (`callerOf`): only the notification centre hands answers over, anyone else is refused.
 */
export async function deliverAnswer(deps: AnswerDeps, input: NotificationAnswerDeliverInput, caller: string | null): Promise<NotificationAnswerDeliverOutput> {
  if (caller !== NOTIFICATION_ANSWERS_CALLER) throw new Error('an answer is taken from the notification centre only')
  // The row is read, changed and written back: two answers at once would each write over the mark of the other.
  return deps.store.inReminderQueue(input.userId, async () => {
    // The row is looked up by the person who answered: a member of a group the reminder was not raised for has none.
    const row = await deps.ledger.raised(input.userId, input.occurrenceKey)
    if (row === null) return ignored('not-raised-for-this-person')
    if (input.kind === 'step') return stepAnswered(deps, row, input)
    if (input.kind === 'choice') return choiceTapped(deps, row, input)
    return ignored('unknown-kind')
  })
}
