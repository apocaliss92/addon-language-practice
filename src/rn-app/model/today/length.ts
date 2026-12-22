import { ReviewMinutesSchema, type ReviewMinutes } from '../../../shared/progress.js'

/** The length chosen in Oggi: it holds for the local day it was chosen on. Kept on the phone, never sent. */
export interface TodayLength {
  readonly day: string
  readonly minutes: ReviewMinutes
}

export function serialiseLength(length: TodayLength): string {
  return JSON.stringify(length)
}

export function parseLength(text: string | null): TodayLength | null {
  if (text === null) return null
  try {
    const value: unknown = JSON.parse(text)
    if (typeof value !== 'object' || value === null || !('day' in value) || !('minutes' in value) || typeof value.day !== 'string') return null
    const minutes = ReviewMinutesSchema.safeParse(value.minutes)
    return minutes.success ? { day: value.day, minutes: minutes.data } : null
  } catch {
    return null
  }
}

export interface EffectiveLength {
  readonly minutes: ReviewMinutes
  /** True when today's length differs from the usual one: Oggi says "Solo per oggi". */
  readonly onlyToday: boolean
}

/** Today's length when one was chosen for this day, else the usual one. */
export function effectiveLength(usual: ReviewMinutes, stored: TodayLength | null, day: string): EffectiveLength {
  if (stored === null || stored.day !== day) return { minutes: usual, onlyToday: false }
  return { minutes: stored.minutes, onlyToday: stored.minutes !== usual }
}
