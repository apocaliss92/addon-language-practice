/**
 * Local time from an IANA time-zone name (`Europe/Rome`), not from a fixed UTC offset: the offset of a
 * zone changes twice a year, a name stays right across the change. The hub (Node) and the phone (the app
 * runtime) both read it through `Intl`; a name the runtime does not know falls back to UTC rather than
 * throwing, so a bad stored value never stops the app or the reminder tick.
 */

export const FALLBACK_ZONE = 'UTC'

export interface LocalTime {
  /** The local calendar day, `YYYY-MM-DD`. */
  readonly day: string
  /** 0 = Sunday. */
  readonly weekday: number
  /** Minutes since local midnight. */
  readonly minutes: number
}

const WEEKDAYS: Readonly<Record<string, number>> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }

const formatters = new Map<string, Intl.DateTimeFormat | null>()

function formatterFor(zone: string): Intl.DateTimeFormat | null {
  const cached = formatters.get(zone)
  if (cached !== undefined) return cached
  let made: Intl.DateTimeFormat | null
  try {
    made = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      weekday: 'short',
    })
  } catch {
    made = null
  }
  formatters.set(zone, made)
  return made
}

/** Whether the runtime knows this zone name. */
export function isTimeZone(zone: string): boolean {
  return zone.length > 0 && zone.length <= 64 && formatterFor(zone) !== null
}

export function localTime(now: Date, zone: string): LocalTime {
  const formatter = formatterFor(zone) ?? formatterFor(FALLBACK_ZONE)
  if (formatter === null) {
    const iso = now.toISOString()
    return { day: iso.slice(0, 10), weekday: now.getUTCDay(), minutes: now.getUTCHours() * 60 + now.getUTCMinutes() }
  }
  const parts: Record<string, string> = {}
  for (const part of formatter.formatToParts(now)) parts[part.type] = part.value
  return {
    day: `${parts['year']}-${parts['month']}-${parts['day']}`,
    weekday: WEEKDAYS[parts['weekday'] ?? ''] ?? 0,
    minutes: Number(parts['hour']) * 60 + Number(parts['minute']),
  }
}

/** The local calendar day, `YYYY-MM-DD`, in a zone. */
export function dayKey(now: Date, zone: string): string {
  return localTime(now, zone).day
}

/** The zone this device is in right now, or UTC when the runtime cannot say. */
export function deviceTimeZone(): string {
  try {
    const zone = new Intl.DateTimeFormat().resolvedOptions().timeZone
    return typeof zone === 'string' && isTimeZone(zone) ? zone : FALLBACK_ZONE
  } catch {
    return FALLBACK_ZONE
  }
}

/**
 * The closest fixed zone for a legacy whole-hour offset (minutes east of UTC): `Etc/GMT-2` is two hours
 * EAST, the sign of the name is inverted. A half-hour offset has no such name and reads as UTC; the
 * phone replaces either with its real zone the next time it opens.
 */
export function zoneFromUtcOffset(utcOffsetMin: number): string {
  if (utcOffsetMin === 0 || utcOffsetMin % 60 !== 0) return FALLBACK_ZONE
  const hours = utcOffsetMin / 60
  if (hours < -12 || hours > 14) return FALLBACK_ZONE
  return `Etc/GMT${hours > 0 ? '-' : '+'}${Math.abs(hours)}`
}
