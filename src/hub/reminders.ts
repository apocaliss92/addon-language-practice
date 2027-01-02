/**
 * The reminder tick: once a minute the hub looks at every learner with reminders on, and for the ones whose picked
 * time has passed (and who have not practised today) it raises one notification to that person through the
 * notification centre (`notification-send`), with a few words to guess and two buttons that send it again later.
 * It also sends the reminders a person postponed, when their time comes.
 */
import { isCapMethodAbsent, type NotificationRaiseInput, type NotificationRaiseOutput, type NotificationRaiseResult } from '@dominevo/types'
import { APP_ID } from '../app-source.js'
import type { LevelContent } from '../shared/content/lesson.js'
import { splitPair } from '../shared/content/common.js'
import { reviewTargetOf } from '../shared/landing.js'
import { dayKey, dueCount, guessWordsOf, practisedOn, shouldRemind } from '../shared/progress.js'
import type { ReminderCandidate } from './progress-store.js'
import { dayOfPostponed, dayOfTap, HOUR_MS, postponedKey, postponementDue, RAISED_KEPT_DAYS, reminderKey, type Postponement, type RaisedRow, type RaisedStep } from './reminder-ledger.js'
import { quizSteps, type QuizStep } from './reminder-quiz.js'
import { reminderNotice } from './reminder-text.js'

export const REMINDER_TICK_MS = 60_000
/** After this long an unsent reminder is not sent any more: it would arrive when the evening is over. */
export const REMINDER_KEEP_MS = 4 * HOUR_MS
const DAY_MS = 24 * HOUR_MS

/** The part of the reminder ledger the tick uses. */
export interface ReminderRows {
  raised(userId: string, occurrenceKey: string): Promise<RaisedRow | null>
  putRaised(row: RaisedRow): Promise<void>
  postponements(): Promise<readonly Postponement[]>
  /** Forgets this postponement, and not one stored since. */
  clearPostponement(postponement: Postponement): Promise<void>
  dropRaisedBefore(day: string): Promise<number>
}

export interface ReminderSource {
  reminderCandidates(): Promise<readonly ReminderCandidate[]>
  /** Records the local day a learner was reminded: one day per learner, whatever the pair. */
  markReminded(userId: string, day: string): Promise<void>
  /** One piece of work at a time on the reminder rows of a learner: the queue their answers are applied in. */
  inReminderQueue<T>(userId: string, work: () => Promise<T>): Promise<T>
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

/** One reminder that keeps failing. */
interface Failing {
  /** What was said of it. */
  readonly said: ReadonlySet<string>
  /** The tick (epoch ms) it was last tried in: one that is not tried any more is forgotten. */
  readonly triedAt: number
}

/** What one process remembers between ticks. */
export interface ReminderTickState {
  /** The UTC day the old rows were last removed on. */
  cleanedDay: string | null
  /** The reminders that cannot be raised now, by key: each is said once per reason, and once when it is over. */
  failing?: ReadonlyMap<string, Failing>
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

/** What became of one raise. `retry`: the day is not marked, a later tick tries again. */
type Outcome = 'sent' | 'retry' | 'nowhere' | 'refused'

interface Sending {
  readonly userId: string
  /** The pair that fired, or the pair of the postponed reminder. */
  readonly candidate: ReminderCandidate
  /** The words due in every pair of the learner. */
  readonly due: number
  /** All of them are of the candidate's pair. */
  readonly oneCourse: boolean
  readonly occurrenceKey: string
  /** The learner's day it is the reminder of. */
  readonly day: string
  readonly seq: number
}

/** The words due in all the pairs, and whether they are all of the one that is asked about. */
function dueOf(candidate: ReminderCandidate, candidates: readonly ReminderCandidate[], now: Date): Pick<Sending, 'due' | 'oneCourse'> {
  const due = wordsDue(candidates, now)
  return { due, oneCourse: wordsDue([candidate], now) === due }
}

const isSent = (r: NotificationRaiseResult): boolean => r.status === 'queued' || r.status === 'duplicate'
const isLater = (r: NotificationRaiseResult): boolean => r.status === 'failed' || (r.status === 'refused' && r.reason === 'rate-limited')
const reasonOf = (r: NotificationRaiseResult): string => (r.status === 'refused' ? r.reason : r.status === 'failed' ? `failed: ${r.error}` : r.status)

const stepRow = (step: QuizStep): RaisedStep => ({ ...step, choices: step.choices.map((choice) => ({ ...choice })) })

/** How long the centre asks to wait: until the first of the learner's devices is free. 0 when it does not say, or something else failed. */
const waitOf = (results: readonly NotificationRaiseResult[]): number =>
  Math.min(...results.filter(isLater).map((r) => (r.status === 'refused' ? (r.retryAfterMs ?? 0) : 0)))

/** Moves the time a reminder was raised at; what was answered in the meantime is on the row and stays. */
async function raisedNow(source: ReminderSource, { userId, occurrenceKey }: RaisedRow, now: Date): Promise<void> {
  await source.inReminderQueue(userId, async () => {
    const row = await source.reminders.raised(userId, occurrenceKey)
    if (row !== null) await source.reminders.putRaised({ ...row, raisedAt: now.toISOString() })
  })
}

/** The entry of a hub that does not have the call, which is the same for every learner. */
const HUB = 'hub'

/** Notes that a reminder is still not raised, and says why when this reason is new. */
function trouble({ state, log }: ReminderTick, key: string, now: Date, reason: string, message: string, extras: ReminderLogExtras): void {
  const said = state.failing?.get(key)?.said ?? new Set<string>()
  if (!said.has(reason)) log.warn(message, extras)
  state.failing = new Map([...(state.failing ?? []), [key, { said: new Set([...said, reason]), triedAt: now.getTime() }]])
}

/** The reminder is raised, or given up: what was failing is over. */
function settled({ state, log }: ReminderTick, key: string, outcome: Outcome, extras: ReminderLogExtras): void {
  const over = [key, HUB].filter((k) => state.failing?.has(k) ?? false)
  if (over.length === 0) return
  state.failing = new Map([...(state.failing ?? [])].filter(([k]) => !over.includes(k)))
  if (outcome === 'sent') log.info('a reminder that could not be raised before is raised now', extras)
}

async function send(tick: ReminderTick, sending: Sending, now: Date): Promise<Outcome> {
  const { source, raiser, log, state } = tick
  const { userId, candidate, occurrenceKey, day, seq } = sending
  const { progress } = candidate
  const about: ReminderLogExtras = { meta: { userId } }
  if (now.getTime() < (state.heldUntil?.get(userId) ?? 0)) {
    // Still tried, so what was said of it is not said again.
    const failing = state.failing?.get(occurrenceKey)
    if (failing !== undefined) state.failing = new Map([...(state.failing ?? []), [occurrenceKey, { ...failing, triedAt: now.getTime() }]])
    return 'retry'
  }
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
  const notice = (asked: readonly QuizStep[]) => reminderNotice(progress.reminder.locale, { dueCount: sending.due, steps: asked, learned: sending.oneCourse && pair === progress.pair ? (splitPair(pair)?.to ?? pair) : null })
  const input = (asked: readonly QuizStep[], withContent: boolean): NotificationRaiseInput => {
    const { title, body, content, choices } = notice(asked)
    return {
      occurrenceKey,
      recipients: [{ kind: 'user', userId }],
      title,
      body,
      category: 'home',
      open: { app: APP_ID, target: reviewTargetOf(pair) },
      notAfter: now.getTime() + REMINDER_KEEP_MS,
      ...(withContent && content !== undefined ? { content } : {}),
      ...(choices.length === 0 ? {} : { choices: [...choices] }),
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
  // Raised only now, after earlier tries: its row is kept from now on.
  if (known !== null && results.some((r) => r.status === 'queued')) await raisedNow(source, known, now)
  if (results.some(isSent)) return 'sent'
  if (results.some(isLater)) {
    const wait = waitOf(results)
    if (wait > 0) {
      state.heldUntil = new Map([...(state.heldUntil ?? []), [userId, now.getTime() + wait]])
    }
    const reason = [...new Set(results.filter(isLater).map(reasonOf))].join(', ')
    trouble(tick, occurrenceKey, now, reason, `the notification centre did not take a reminder (${reason}); it is raised again ${wait > 0 ? `in ${Math.ceil(wait / 1000)} s` : 'at every tick'} until it does`, about)
    return 'retry'
  }
  if (results.every((r) => r.status === 'refused' && r.reason === 'no-target')) {
    log.warn('a learner has nowhere to be reminded (no device takes notifications): no reminder today', about)
    return 'nowhere'
  }
  log.warn(`the notification centre refused a reminder (${[...new Set(results.map(reasonOf))].join(', ')}): no reminder today`, about)
  return 'refused'
}

/** A raise that threw (a hub without the call, a store that is down) never leaves the tick. */
async function attempt(tick: ReminderTick, sending: Sending, now: Date): Promise<Outcome> {
  const about: ReminderLogExtras = { meta: { userId: sending.userId } }
  try {
    const outcome = await send(tick, sending, now)
    if (outcome !== 'retry') settled(tick, sending.occurrenceKey, outcome, about)
    return outcome
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    const unknown = isCapMethodAbsent(error)
    const needs = unknown && tick.needs !== undefined ? `; it needs a hub server ${tick.needs}` : ''
    trouble(tick, unknown ? HUB : sending.occurrenceKey, now, reason, `a study reminder cannot be raised (${reason})${needs}; every tick tries again`, about)
    return 'retry'
  }
}

const wordsDue = (candidates: readonly ReminderCandidate[], now: Date): number => candidates.reduce((sum, c) => sum + dueCount(c.progress, now), 0)

/** One learner in one pass. */
interface Learner {
  readonly userId: string
  /** Their pairs with reminders on; none when they turned them off. */
  readonly candidates: readonly ReminderCandidate[]
  /** The last day they were reminded, over all their pairs. */
  readonly last: string | null
}

/** A postponed reminder that still stands, and the pair and the day it is the reminder of. */
interface Standing {
  readonly postponement: Postponement
  readonly candidate: ReminderCandidate
  readonly day: string
}

/** Forgets a postponed reminder that will not come, and says why: the person asked for it. */
async function drop(tick: ReminderTick, postponement: Postponement, why: string): Promise<void> {
  await forget(tick, postponement)
  tick.log.info(`a postponed reminder is dropped (${why})`, { meta: { userId: postponement.userId } })
}

const forget = ({ source }: ReminderTick, postponement: Postponement): Promise<void> =>
  source.inReminderQueue(postponement.userId, () => source.reminders.clearPostponement(postponement))

/** The postponed reminder when it is still to be sent, now or later; null when it is over, and then it is forgotten. */
async function standing(tick: ReminderTick, postponement: Postponement, { candidates, last }: Learner, now: Date): Promise<Standing | null> {
  const candidate = candidates.find((c) => c.progress.pair === postponement.pair)
  if (candidate === undefined) {
    await drop(tick, postponement, 'the reminder of its language is off')
    return null
  }
  const clock = candidate.progress.reminder
  const standing: Standing = { postponement, candidate, day: dayOfPostponed(postponement, now, clock) }
  if (!postponementDue(postponement, now, clock.timeZone)) return standing
  // The reminder of a day after the tap went already: one of the two is enough.
  if (last !== null && last > dayOfTap(postponement, clock)) {
    await drop(tick, postponement, 'the reminder of a later day went first')
    return null
  }
  if (wordsDue(candidates, now) > 0) return standing
  await drop(tick, postponement, 'no word is due any more')
  return null
}

/** Sends the reminder of today when its time has come. False when there is none to send. */
async function sendDaily(tick: ReminderTick, { userId, candidates, last }: Learner, postponed: Standing | null, now: Date): Promise<boolean> {
  if (candidates.some((c) => practisedOn(c.progress, dayKey(now, c.progress.reminder.timeZone)))) return false
  const candidate = candidates.find((c) => shouldRemind(now, c.progress, last))
  if (candidate === undefined) return false
  const day = dayKey(now, candidate.progress.reminder.timeZone)
  if (postponed?.day === day) return false
  const outcome = await attempt(tick, { userId, candidate, ...dueOf(candidate, candidates, now), occurrenceKey: reminderKey(userId, day, 0), day, seq: 0 }, now)
  if (outcome !== 'retry') await tick.source.markReminded(userId, day)
  return true
}

/** Sends a postponed reminder when its time has come. False when the learner is left without one: it cannot be delivered. */
async function sendPostponed(tick: ReminderTick, { postponement, candidate, day }: Standing, { userId, candidates, last }: Learner, now: Date): Promise<boolean> {
  if (!postponementDue(postponement, now, candidate.progress.reminder.timeZone)) return true
  const sending = { userId, candidate, ...dueOf(candidate, candidates, now), occurrenceKey: postponedKey(postponement.tappedKey), day, seq: postponement.seq + 1 }
  const outcome = await attempt(tick, sending, now)
  if (outcome === 'retry') return true
  // Marked before it is forgotten: if either fails it is raised again under the same key, which the centre knows.
  if (outcome === 'sent' && day !== last) await tick.source.markReminded(userId, day)
  if (outcome === 'sent') await forget(tick, postponement)
  else await drop(tick, postponement, outcome === 'nowhere' ? 'no device takes notifications' : 'the notification centre refused it')
  return outcome === 'sent'
}

/** At most one reminder for one learner: the one of today, or the postponed one, which goes first when it is the reminder of today. */
async function remind(tick: ReminderTick, learner: Learner, postponement: Postponement | undefined, now: Date): Promise<void> {
  const postponed = postponement === undefined ? null : await standing(tick, postponement, learner, now)
  if (await sendDaily(tick, learner, postponed, now)) return
  if (postponed === null || (await sendPostponed(tick, postponed, learner, now))) return
  await sendDaily(tick, learner, null, now)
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
 * Runs one pass. Every reminder is the reminder of ONE day of the learner, and a day has at most one, however many
 * language pairs they study: it is raised for the first pair whose picked time has passed, and it counts the words
 * due in all of their pairs. A postponed reminder of that day takes its place (`dayOfPostponed`). A learner who
 * practised any pair today is left alone. A raise that failed marks no day, so a later tick tries again; nothing a
 * single learner causes stops the others.
 */
export async function runReminderTick(tick: ReminderTick, now: Date): Promise<void> {
  const byUser = new Map<string, readonly ReminderCandidate[]>()
  for (const candidate of await tick.source.reminderCandidates()) {
    byUser.set(candidate.userId, [...(byUser.get(candidate.userId) ?? []), candidate])
  }
  const postponed = new Map((await tick.source.reminders.postponements()).map((p) => [p.userId, p]))
  for (const userId of new Set([...postponed.keys(), ...byUser.keys()])) {
    const candidates = byUser.get(userId) ?? []
    const last = candidates.map((c) => c.lastReminderDay).filter((d) => d !== null).sort().at(-1) ?? null
    try {
      await remind(tick, { userId, candidates, last }, postponed.get(userId), now)
    } catch (error) {
      tick.log.warn(`a reminder could not be handled (${String(error)}); the next tick tries again`, { meta: { userId } })
    }
  }
  tick.state.failing = new Map([...(tick.state.failing ?? [])].filter(([, { triedAt }]) => triedAt === now.getTime()))
  await removeOldRows(tick, now)
}
