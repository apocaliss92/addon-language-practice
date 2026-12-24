import { REVIEW_TODAY_TARGET } from '../../shared/landing.js'

export type Landing = 'review'

/** What the app was opened for (`useKitLaunchParams().target`); null when it was opened plainly, or for something this app does not know. */
export function landingOf(target: string | undefined): Landing | null {
  return target === REVIEW_TODAY_TARGET ? 'review' : null
}
