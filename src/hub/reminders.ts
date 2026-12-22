/**
 * The reminder tick: once a minute the hub looks at every learner with reminders on, and for the
 * ones whose picked time has passed (and who have not practised today) it raises one event. The
 * event goes through the notification center (`language-practice/reminder`); the learner's own
 * notification rule decides where it lands.
 */
import { shouldRemind, dayKey, dueCount, practisedOn, type Progress } from '../shared/progress.js'
import type { ReminderCandidate } from './progress-store.js'

export interface ReminderSource {
  reminderCandidates(): Promise<readonly ReminderCandidate[]>
  /** Records the local day a learner was reminded: one day per learner, whatever the pair. */
  markReminded(userId: string, day: string): Promise<void>
}

export interface ReminderSink {
  remind(userId: string, dueCount: number, progress: Progress): void
}

export const REMINDER_TICK_MS = 60_000

/**
 * Runs one pass. A learner gets at most ONE reminder per local day, however many language pairs they
 * study: it is raised for the first pair whose picked time has passed, and it counts the words due in
 * all of their pairs. A learner who practised any pair today is left alone. A failure for one learner
 * is thrown away from the others and the day is NOT recorded for it, so the next tick tries again.
 */
export async function runReminderTick(
  source: ReminderSource,
  sink: ReminderSink,
  now: Date,
  onError: (userId: string, error: unknown) => void = () => undefined,
): Promise<void> {
  const byUser = new Map<string, ReminderCandidate[]>()
  for (const candidate of await source.reminderCandidates()) {
    byUser.set(candidate.userId, [...(byUser.get(candidate.userId) ?? []), candidate])
  }
  for (const [userId, candidates] of byUser) {
    const last = candidates.map((c) => c.lastReminderDay).filter((d): d is string => d !== null).sort().at(-1) ?? null
    const practisedToday = candidates.some((c) => practisedOn(c.progress, dayKey(now, c.progress.reminder.timeZone)))
    const due = practisedToday ? undefined : candidates.find((c) => shouldRemind(now, c.progress, last))
    if (due === undefined) continue
    try {
      sink.remind(userId, candidates.reduce((sum, c) => sum + dueCount(c.progress, now), 0), due.progress)
      await source.markReminded(userId, dayKey(now, due.progress.reminder.timeZone))
    } catch (error) {
      // Left unrecorded on purpose: the next tick retries this learner. The caller logs it.
      onError(userId, error)
    }
  }
}
