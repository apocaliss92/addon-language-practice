import type { Progress } from '../../../shared/progress.js'

export interface WeekCell {
  readonly day: string
  /** The learner practised on it. */
  readonly practised: boolean
  readonly today: boolean
  /** A day that has not come yet. */
  readonly future: boolean
  /** 0 = Sunday, as `Date.getUTCDay` and the reminder count them. */
  readonly weekday: number
}

const DAY_MS = 86_400_000

/** The seven days of the week that holds `today` (Monday first), from the days the learner practised. */
export function weekOf(progress: Pick<Progress, 'days'>, today: string): readonly WeekCell[] {
  const base = Date.parse(`${today}T00:00:00Z`)
  const sinceMonday = (new Date(base).getUTCDay() + 6) % 7
  const practised = new Set(progress.days)
  return Array.from({ length: 7 }, (_, i) => {
    const at = new Date(base + (i - sinceMonday) * DAY_MS)
    const day = at.toISOString().slice(0, 10)
    return { day, practised: practised.has(day), today: day === today, future: day > today, weekday: at.getUTCDay() }
  })
}
