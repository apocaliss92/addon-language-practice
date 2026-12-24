/**
 * The reminder tick: once a minute the hub looks at every learner with reminders on, and for the ones whose picked
 * time has passed (and who have not practised today) it raises one notification to that person through the
 * notification centre (`notification-send`), with a few words to guess and two buttons that send it again later.
 * It also sends the reminders a person postponed, when their time comes.
 */
import type { NotificationRaiseInput, NotificationRaiseOutput, NotificationRaiseResult } from '@dominevo/types'
import { APP_ID } from '../app-source.js'
import type { LevelContent } from '../shared/content/lesson.js'
import { splitPair } from '../shared/content/common.js'
import { REVIEW_TODAY_TARGET } from '../shared/landing.js'
import { dayKey, dueCount, guessWordsOf, practisedOn, shouldRemind } from '../shared/progress.js'
import type { ReminderCandidate } from './progress-store.js'
import { HOUR_MS, postponementDue, RAISED_KEPT_DAYS, type Postponement, type RaisedRow, type RaisedStep } from './reminder-ledger.js'
import { quizSteps, type QuizStep } from './reminder-quiz.js'
import { reminderNotice } from './reminder-text.js'

export const REMINDER_TICK_MS = 60_000
/** After this long an unsent reminder is not sent any more: it would arrive when the evening is over. */
export const REMINDER_KEEP_MS = 4 * HOUR_MS
/** What a tap on the reminder opens in the app. */
export const REMINDER_TARGET = REVIEW_TODAY_TARGET
const DAY_MS = 24 * HOUR_MS

/** The part of the reminder ledger the tick uses. */
export interface ReminderRows {
  raised(userId: string, occurrenceKey: string): Promise<RaisedRow | null>
  putRaised(row: RaisedRow): Promise<void>
  postponements(): Promise<readonly Postponement[]>
  clearPostponement(userId: string): Promise<void>
  dropRaisedBefore(day: string): Promise<number>
}

export interface ReminderSource {
  reminderCandidates(): Promise<readonly ReminderCandidate[]>
  /** Records the local day a learner was reminded: one day per learner, whatever the pair. */
  markReminded(userId: string, day: string): Promise<void>
  readonly reminders: ReminderRows
}

/** The notification centre's `raise`. It throws on a hub that does not have it. */
export interface ReminderRaiser {
  raise(input: NotificationRaiseInput): Promise<NotificationRaiseOutput>
}

export interface ReminderLog {
  warn(message: string): void
  info(message: string): void
}

/** What one process remembers between ticks. */
export interface ReminderTickState {
  /** The UTC day the old rows were last removed on. */
  cleanedDay: string | null
  /** The reasons a raise threw, each said once. */
  said?: ReadonlySet<string>
}

export interface ReminderTick {
  readonly source: ReminderSource
  readonly raiser: ReminderRaiser
  /** The levels of a pair, for the questions; none when the content is not there. */
  readonly course: (pair: string) => readonly LevelContent[]
  readonly log: ReminderLog
  readonly state: ReminderTickState
  /** The server version the reminder needs, named when the hub cannot raise. */
  readonly needs?: string
}

export function reminderKey(userId: string, day: string, seq: number): string {
  return `rem:${userId}:${day}:${seq}`
}

/** What became of one raise. `retry`: nothing is recorded, the next tick tries again. */
type Outcome = 'sent' | 'retry' | 'nowhere' | 'refused'

interface Sending {
  readonly userId: string
  /** The pair that fired, or the pair of the postponed reminder. */
  readonly candidate: ReminderCandidate
  /** The words due in every pair of the learner. */
  readonly due: number
  readonly day: string
  readonly seq: number
}

const isSent = (r: NotificationRaiseResult): boolean => r.status === 'queued' || r.status === 'duplicate'
const isLater = (r: NotificationRaiseResult): boolean => r.status === 'failed' || (r.status === 'refused' && r.reason === 'rate-limited')
const reasonOf = (r: NotificationRaiseResult): string => (r.status === 'refused' ? r.reason : r.status === 'failed' ? `failed: ${r.error}` : r.status)

const stepRow = (step: QuizStep): RaisedStep => ({
  step: step.step,
  kind: step.kind,
  cardId: step.cardId,
  ...(step.lessonId === undefined ? {} : { lessonId: step.lessonId }),
  correct: step.correct,
  ...(step.kind === 'sentence' ? { texts: Object.fromEntries(step.choices.map((c) => [c.id, c.text])) } : {}),
})

async function send(tick: ReminderTick, sending: Sending, now: Date): Promise<Outcome> {
  const { source, raiser, log } = tick
  const { userId, candidate, day, seq } = sending
  const { progress } = candidate
  const occurrenceKey = reminderKey(userId, day, seq)
  if (occurrenceKey.length > 200) {
    log.warn('a reminder is not raised: its key is longer than the notification centre takes')
    return 'refused'
  }
  const steps = quizSteps({ modules: tick.course(progress.pair), progress, now, occurrenceKey, count: guessWordsOf(progress) })
  const notice = (asked: readonly QuizStep[]) => reminderNotice(progress.reminder.locale, { dueCount: sending.due, steps: asked, learned: splitPair(progress.pair)?.to ?? progress.pair })
  const input = (asked: readonly QuizStep[], withContent: boolean): NotificationRaiseInput => {
    const { title, body, content, choices } = notice(asked)
    return {
      occurrenceKey,
      recipients: [{ kind: 'user', userId }],
      title,
      body,
      category: 'home',
      open: { app: APP_ID, target: REMINDER_TARGET },
      notAfter: now.getTime() + REMINDER_KEEP_MS,
      ...(withContent ? { content } : {}),
      choices: [...choices],
    }
  }
  let asked: readonly QuizStep[] = steps
  let { results } = await raiser.raise(input(asked, true))
  const refusal = results.find((r) => r.status === 'refused' && r.reason === 'content-refused')
  if (refusal !== undefined && !results.some(isSent)) {
    const why = refusal.status === 'refused' ? `${refusal.contentRefusal?.reason ?? 'unknown'} at ${refusal.contentRefusal?.detail ?? 'an unnamed place'}` : ''
    log.warn(`the notification centre refused what a reminder shows (${why}); it is raised plain`)
    asked = []
    results = (await raiser.raise(input(asked, false))).results
  }
  if (results.some(isSent)) {
    // A reminder the centre already held was made by an earlier call: its questions are not known here, so none is claimed.
    if ((await source.reminders.raised(userId, occurrenceKey)) === null) {
      const fresh = results.some((r) => r.status === 'queued')
      await source.reminders.putRaised({ userId, occurrenceKey, pair: progress.pair, day, raisedAt: now.toISOString(), seq, steps: fresh ? asked.map(stepRow) : [], postponed: null })
    }
    return 'sent'
  }
  if (results.some(isLater)) return 'retry'
  if (results.every((r) => r.status === 'refused' && r.reason === 'no-target')) {
    log.warn('a learner has nowhere to be reminded (no device takes notifications): no reminder today')
    return 'nowhere'
  }
  log.warn(`the notification centre refused a reminder (${[...new Set(results.map(reasonOf))].join(', ')}): no reminder today`)
  return 'refused'
}

/** A raise that threw (a hub without the capability, a store that is down): said once per reason, never out of the tick. */
async function attempt(tick: ReminderTick, sending: Sending, now: Date): Promise<Outcome> {
  try {
    return await send(tick, sending, now)
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    if (!(tick.state.said?.has(reason) ?? false)) {
      tick.state.said = new Set([...(tick.state.said ?? []), reason])
      tick.log.warn(`a study reminder cannot be raised (${reason})${tick.needs === undefined ? '' : `; it needs a hub server ${tick.needs}`}; the next tick tries again`)
    }
    return 'retry'
  }
}

/**
 * Runs one pass. A learner gets at most ONE reminder per local day, however many language pairs they study: it is
 * raised for the first pair whose picked time has passed, and it counts the words due in all of their pairs. A
 * learner who practised any pair today is left alone. A raise that failed records nothing, so the next tick tries
 * again; nothing a single learner causes stops the others.
 */
export async function runReminderTick(tick: ReminderTick, now: Date): Promise<void> {
  const { source, state } = tick
  const byUser = new Map<string, ReminderCandidate[]>()
  for (const candidate of await source.reminderCandidates()) {
    byUser.set(candidate.userId, [...(byUser.get(candidate.userId) ?? []), candidate])
  }
  const dueOf = (candidates: readonly ReminderCandidate[]): number => candidates.reduce((sum, c) => sum + dueCount(c.progress, now), 0)
  /** The days marked in this pass, so a postponed reminder sent now counts for the day's own one below. */
  const marked = new Map<string, string>()

  for (const postponement of await source.reminders.postponements()) {
    const { userId } = postponement
    const candidates = byUser.get(userId) ?? []
    const candidate = candidates.find((c) => c.progress.pair === postponement.pair)
    try {
      // Reminders were turned off in the meantime: it is not sent.
      if (candidate === undefined) {
        await source.reminders.clearPostponement(userId)
        continue
      }
      const zone = candidate.progress.reminder.timeZone
      if (!postponementDue(postponement, now, zone)) continue
      const due = dueOf(candidates)
      if (due === 0) {
        await source.reminders.clearPostponement(userId)
        continue
      }
      const day = dayKey(now, zone)
      const outcome = await attempt(tick, { userId, candidate, due, day, seq: postponement.seq + 1 }, now)
      if (outcome === 'retry') continue
      await source.reminders.clearPostponement(userId)
      if (outcome === 'sent' && postponement.kind === 'morning') {
        await source.markReminded(userId, day)
        marked.set(userId, day)
      }
    } catch (error) {
      tick.log.warn(`a postponed reminder could not be handled (${String(error)}); the next tick tries again`)
    }
  }

  for (const [userId, candidates] of byUser) {
    const last = [...candidates.map((c) => c.lastReminderDay), marked.get(userId) ?? null].filter((d): d is string => d !== null).sort().at(-1) ?? null
    const practisedToday = candidates.some((c) => practisedOn(c.progress, dayKey(now, c.progress.reminder.timeZone)))
    const candidate = practisedToday ? undefined : candidates.find((c) => shouldRemind(now, c.progress, last))
    if (candidate === undefined) continue
    try {
      const day = dayKey(now, candidate.progress.reminder.timeZone)
      const outcome = await attempt(tick, { userId, candidate, due: dueOf(candidates), day, seq: 0 }, now)
      if (outcome !== 'retry') await source.markReminded(userId, day)
    } catch (error) {
      tick.log.warn(`a reminder could not be recorded (${String(error)}); the next tick tries again`)
    }
  }

  const today = now.toISOString().slice(0, 10)
  if (state.cleanedDay !== today) {
    try {
      await source.reminders.dropRaisedBefore(new Date(now.getTime() - RAISED_KEPT_DAYS * DAY_MS).toISOString().slice(0, 10))
      state.cleanedDay = today
    } catch (error) {
      tick.log.warn(`the rows of old reminders could not be removed (${String(error)})`)
    }
  }
}
