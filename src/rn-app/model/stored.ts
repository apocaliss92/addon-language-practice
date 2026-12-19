import type { z } from 'zod'

/** A value read back from device storage: null when absent, unreadable or of another shape (a stale write never crashes the app). */
export function parseStored<S extends z.ZodType>(schema: S, raw: string | null): z.infer<S> | null {
  if (raw === null) return null
  let json: unknown
  try {
    json = JSON.parse(raw)
  } catch {
    return null
  }
  const parsed = schema.safeParse(json)
  return parsed.success ? parsed.data : null
}

export function pairOf(languages: { readonly from: string; readonly to: string }): string {
  return `${languages.from}-${languages.to}`
}

/** The pair the app works on: the chosen one while it is on the device, else the first downloaded, else none. */
export function activePair(chosen: string | null, downloaded: readonly string[]): string | null {
  if (chosen !== null && downloaded.includes(chosen)) return chosen
  return downloaded[0] ?? null
}

/** Every half hour of the day, `HH:MM`: the times the reminder can be set to. */
export function reminderTimes(): readonly string[] {
  const times: string[] = []
  for (let minutes = 0; minutes < 24 * 60; minutes += 30) {
    times.push(`${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`)
  }
  return times
}
