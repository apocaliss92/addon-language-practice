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
import { HOUR_MS, postponementDue, RAISED_KEPT_DAYS, replacesReminderOf, type Postponement, type RaisedRow, type RaisedStep } from './reminder-ledger.js'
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

/** Which learner a line is about: the user id, never a name. */
export interface ReminderLogExtras {
  readonly meta: { readonly userId: string }
}

export interface ReminderLog {
  warn(message: string, extras?: ReminderLogExtras): void
  info(message: string, extras?: ReminderLogExtras): void
}

/** What one process remembers between ticks. */
export interface ReminderTickState {
  /** The UTC day the old rows were last removed on. */
  cleanedDay: string | null
  /** The reasons a raise threw, each said once. */
  said?: ReadonlySet<string>
  /** Until when (epoch ms) the centre asked not to raise again, by learner. */
  heldUntil?: ReadonlyMap<string, number>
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

/** What became of one raise. `retry`: the day is not marked, a later tick tries again. */
type Outcome = 'sent' | 'retry' | 'nowhere' | 'refused'

interface Sending {
  readonly userId: string
  /** The pair that fired, or the pair of the postponed reminder. */
  readonly candidate: ReminderCandidate
  /** The words due in every pair of the learner. */
  readonly due: number
  /** The learner's day the reminder belongs to: part of its key. */
  readonly day: string
  readonly seq: number
}

const isSent = (r: NotificationRaiseResult): boolean => r.status === 'queued' || r.status === 'duplicate'
const isLater = (r: NotificationRaiseResult): boolean => r.status === 'failed' || (r.status === 'refused' && r.reason === 'rate-limited')
const reasonOf = (r: NotificationRaiseResult): string => (r.status === 'refused' ? r.reason : r.status === 'failed' ? `failed: ${r.error}` : r.status)

const stepRow = (step: QuizStep): RaisedStep => ({ ...step, choices: step.choices.map((choice) => ({ ...choice })) })

/** How long the centre asks to wait: until the first of the learner's devices is free. 0 when it does not say, or something else failed. */
const waitOf = (results: readonly NotificationRaiseResult[]): number =>
  Math.min(...results.filter(isLater).map((r) => (r.status === 'refused' ? (r.retryAfterMs ?? 0) : 0)))

async function send(tick: ReminderTick, sending: Sending, now: Date): Promise<Outcome> {
  const { source, raiser, log, state } = tick
  const { userId, candidate, day, seq } = sending
  const { progress } = candidate
  if (now.getTime() < (state.heldUntil?.get(userId) ?? 0)) return 'retry'
  const occurrenceKey = reminderKey(userId, day, seq)
  const about: ReminderLogExtras = { meta: { userId } }
  if (occurrenceKey.length > 200) {
    log.warn('a reminder is not raised: its key is longer than the notification centre takes', about)
    return 'refused'
  }
  // What a reminder asks is on its row before the centre has it, and a repeated raise asks the same. So a raise whose
  // answer was lost, found again as `duplicate`, has its questions here, whatever became due in the meantime.
  const known = await source.reminders.raised(userId, occurrenceKey)
  const pair = known?.pair ?? progress.pair
  const remember = (steps: readonly QuizStep[]): Promise<void> =>
    source.reminders.putRaised({ userId, occurrenceKey, pair, day, raisedAt: now.toISOString(), seq, steps: steps.map(stepRow), postponed: null })
  const steps: readonly QuizStep[] = known?.steps ?? quizSteps({ modules: tick.course(pair), progress, now, occurrenceKey, count: guessWordsOf(progress) })
  if (known === null) await remember(steps)
  const notice = (asked: readonly QuizStep[]) => reminderNotice(progress.reminder.locale, { dueCount: sending.due, steps: asked, learned: splitPair(pair)?.to ?? pair })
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
  let { results } = await raiser.raise(input(steps, true))
  const refusal = results.find((r) => r.status === 'refused' && r.reason === 'content-refused')
  if (refusal !== undefined && !results.some(isSent)) {
    const why = refusal.status === 'refused' ? `${refusal.contentRefusal?.reason ?? 'unknown'} at ${refusal.contentRefusal?.detail ?? 'an unnamed place'}` : ''
    log.warn(`the notification centre refused what a reminder shows (${why}); it is raised plain`, about)
    await remember([])
    results = (await raiser.raise(input([], false))).results
  }
  if (results.some(isSent)) return 'sent'
  if (results.some(isLater)) {
    const wait = waitOf(results)
    if (wait > 0) {
      state.heldUntil = new Map([...(state.heldUntil ?? []), [userId, now.getTime() + wait]])
      log.warn(`the notification centre holds a reminder back; it is raised again in ${Math.ceil(wait / 1000)} s`, about)
    }
    return 'retry'
  }
  if (results.every((r) => r.status === 'refused' && r.reason === 'no-target')) {
    log.warn('a learner has nowhere to be reminded (no device takes notifications): no reminder today', about)
    return 'nowhere'
  }
  log.warn(`the notification centre refused a reminder (${[...new Set(results.map(reasonOf))].join(', ')}): no reminder today`, about)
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
      tick.log.warn(`a study reminder cannot be raised (${reason})${tick.needs === undefined ? '' : `; it needs a hub server ${tick.needs}`}; the next tick tries again`, { meta: { userId: sending.userId } })
    }
    return 'retry'
  }
}

type CandidatesByUser = ReadonlyMap<string, readonly ReminderCandidate[]>

/** What the postponed reminders of one pass leave for the reminders of the day. */
interface PostponedPass {
  /** The days marked in this pass, by learner. */
  readonly marked: ReadonlyMap<string, string>
  /** The postponed reminders still to be sent, by learner. */
  readonly waiting: ReadonlyMap<string, Postponement>
}

const wordsDue = (candidates: readonly ReminderCandidate[], now: Date): number => candidates.reduce((sum, c) => sum + dueCount(c.progress, now), 0)

/** What became of one postponed reminder. */
interface PostponedOutcome {
  /** It is still to be sent. */
  readonly waiting: boolean
  /** The day it was sent as the reminder of. */
  readonly marked: string | null
}

async function sendPostponed(tick: ReminderTick, postponement: Postponement, candidates: readonly ReminderCandidate[], now: Date): Promise<PostponedOutcome> {
  const { source } = tick
  const { userId } = postponement
  const over = async (marked: string | null): Promise<PostponedOutcome> => {
    await source.reminders.clearPostponement(userId)
    return { waiting: false, marked }
  }
  const candidate = candidates.find((c) => c.progress.pair === postponement.pair)
  // Reminders were turned off in the meantime: it is not sent.
  if (candidate === undefined) return over(null)
  const zone = candidate.progress.reminder.timeZone
  if (!postponementDue(postponement, now, zone)) return { waiting: true, marked: null }
  const day = dayKey(now, zone)
  // The day's own reminder went before this one was stored (a tap handed over late): one of the two is enough.
  if (postponement.kind === 'morning' && candidates.some((c) => c.lastReminderDay === day)) return over(null)
  const due = wordsDue(candidates, now)
  if (due === 0) return over(null)
  // One that arrives after midnight keeps the day of its tap: under the new day's keys it would take the one that
  // the "In 1 hour" of the next evening needs.
  const keyDay = postponement.kind === 'at' ? dayKey(new Date(postponement.dueAt - HOUR_MS), zone) : day
  const outcome = await attempt(tick, { userId, candidate, due, day: keyDay, seq: postponement.seq + 1 }, now)
  if (outcome === 'retry') return { waiting: true, marked: null }
  if (outcome !== 'sent' || !replacesReminderOf(postponement, day, zone)) return over(null)
  // Marked before it is forgotten: if either fails it is raised again under the same key, which the centre knows.
  await source.markReminded(userId, day)
  return over(day)
}

async function runPostponed(tick: ReminderTick, byUser: CandidatesByUser, now: Date): Promise<PostponedPass> {
  const marked = new Map<string, string>()
  const waiting = new Map<string, Postponement>()
  for (const postponement of await tick.source.reminders.postponements()) {
    const { userId } = postponement
    try {
      const done = await sendPostponed(tick, postponement, byUser.get(userId) ?? [], now)
      if (done.waiting) waiting.set(userId, postponement)
      if (done.marked !== null) marked.set(userId, done.marked)
    } catch (error) {
      waiting.set(userId, postponement)
      tick.log.warn(`a postponed reminder could not be handled (${String(error)}); the next tick tries again`, { meta: { userId } })
    }
  }
  return { marked, waiting }
}

async function runDaily(tick: ReminderTick, byUser: CandidatesByUser, { marked, waiting }: PostponedPass, now: Date): Promise<void> {
  for (const [userId, candidates] of byUser) {
    const last = [...candidates.map((c) => c.lastReminderDay), marked.get(userId) ?? null].filter((d): d is string => d !== null).sort().at(-1) ?? null
    const practisedToday = candidates.some((c) => practisedOn(c.progress, dayKey(now, c.progress.reminder.timeZone)))
    const candidate = practisedToday ? undefined : candidates.find((c) => shouldRemind(now, c.progress, last))
    if (candidate === undefined) continue
    const zone = candidate.progress.reminder.timeZone
    const day = dayKey(now, zone)
    const postponed = waiting.get(userId)
    if (postponed !== undefined && replacesReminderOf(postponed, day, zone)) continue
    try {
      const outcome = await attempt(tick, { userId, candidate, due: wordsDue(candidates, now), day, seq: 0 }, now)
      if (outcome !== 'retry') await tick.source.markReminded(userId, day)
    } catch (error) {
      tick.log.warn(`a reminder could not be recorded (${String(error)}); the next tick tries again`, { meta: { userId } })
    }
  }
}

async function removeOldRows({ source, state, log }: ReminderTick, now: Date): Promise<void> {
  const today = now.toISOString().slice(0, 10)
  if (state.cleanedDay === today) return
  try {
    await source.reminders.dropRaisedBefore(new Date(now.getTime() - RAISED_KEPT_DAYS * DAY_MS).toISOString().slice(0, 10))
    state.cleanedDay = today
  } catch (error) {
    log.warn(`the rows of old reminders could not be removed (${String(error)})`)
  }
}

/**
 * Runs one pass. A learner gets at most ONE reminder per local day, however many language pairs they study: it is
 * raised for the first pair whose picked time has passed, and it counts the words due in all of their pairs. A
 * postponed reminder due that same day takes its place (`replacesReminderOf`). A learner who practised any pair today
 * is left alone. A raise that failed marks no day, so a later tick tries again; nothing a single learner causes stops
 * the others.
 */
export async function runReminderTick(tick: ReminderTick, now: Date): Promise<void> {
  const byUser = new Map<string, readonly ReminderCandidate[]>()
  for (const candidate of await tick.source.reminderCandidates()) {
    byUser.set(candidate.userId, [...(byUser.get(candidate.userId) ?? []), candidate])
  }
  await runDaily(tick, byUser, await runPostponed(tick, byUser, now), now)
  await removeOldRows(tick, now)
}
