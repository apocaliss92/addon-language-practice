import { useEffect, useState } from 'react'
import { AppState } from 'react-native'
import { dayKey, deviceTimeZone } from '../../shared/time-zone.js'

/** How often the day is looked at again while the screen is open. */
export const DAY_CHECK_MS = 30_000

/** The day (in the phone's zone) and the zone, as of this moment. */
export const dayNow = (now: Date = new Date()): { readonly day: string; readonly zone: string } => {
  const zone = deviceTimeZone()
  return { day: dayKey(now, zone), zone }
}

/**
 * The day Today is on. It moves by itself at midnight, when the zone changes and when the app returns to the
 * foreground, so a review opened after midnight belongs to the new day. Re-renders only when the day or the zone changes.
 */
export function useDay(): { readonly day: string; readonly zone: string } {
  const [current, setCurrent] = useState(() => dayNow())
  useEffect(() => {
    const look = (): void => {
      const next = dayNow()
      setCurrent((c) => (c.day === next.day && c.zone === next.zone ? c : next))
    }
    const timer = setInterval(look, DAY_CHECK_MS)
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') look()
    })
    look()
    return () => {
      clearInterval(timer)
      sub.remove()
    }
  }, [])
  return current
}
