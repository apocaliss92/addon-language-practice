import { recordReviewMinutes, type Progress } from '../../../shared/progress.js'

/** This phone's own running total of review minutes for `day`, from what the progress holds. */
export function minutesOnThisPhone(progress: Progress, day: string, deviceId: string): number {
  const today = progress.reviewMinutesToday
  return today === null || today.day !== day ? 0 : (today.byDevice[deviceId] ?? 0)
}

/** A sitting of `minutes` ended on this phone: added to what this phone already did that day. Nothing to add changes nothing. */
export function addSitting(progress: Progress, day: string, deviceId: string, minutes: number, now: Date): Progress {
  return minutes <= 0 ? progress : recordReviewMinutes(progress, day, deviceId, minutesOnThisPhone(progress, day, deviceId) + minutes, now)
}
