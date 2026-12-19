/**
 * The reminder tick: once a minute the hub looks at every learner with reminders on, and for the
 * ones whose picked time has passed (and who have not practised today) it raises one event. The
 * event goes through the notification center (`language-practice/reminder`); the learner's own
 * notification rule decides where it lands.
 */
import { shouldRemind, dayKey, dueCount, type Progress } from '../shared/progress.js'
import type { ReminderCandidate } from './progress-store.js'

export interface ReminderSource {
  reminderCandidates(): Promise<readonly ReminderCandidate[]>
  markReminded(userId: string, pair: string, day: string): Promise<void>
}

export interface ReminderSink {
  remind(userId: string, dueCount: number, progress: Progress): void
}

export const REMINDER_TICK_MS = 60_000

/**
 * Runs one pass. A failure for one learner is thrown away from the others and the day is NOT
 * recorded for it, so the next tick tries again.
 */
export async function runReminderTick(
  source: ReminderSource,
  sink: ReminderSink,
  now: Date,
  onError: (userId: string, error: unknown) => void = () => undefined,
): Promise<void> {
  for (const candidate of await source.reminderCandidates()) {
    const { userId, progress, lastReminderDay } = candidate
    if (!shouldRemind(now, progress, lastReminderDay)) continue
    try {
      sink.remind(userId, dueCount(progress, now), progress)
      await source.markReminded(userId, progress.pair, dayKey(now, progress.reminder.utcOffsetMin))
    } catch (error) {
      // Left unrecorded on purpose: the next tick retries this learner. The caller logs it.
      onError(userId, error)
    }
  }
}
