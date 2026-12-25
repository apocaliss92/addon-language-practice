import { REVIEW_TODAY_TARGET } from '../../shared/landing.js'
import { splitPair } from '../../shared/content/common.js'

export interface Landing {
  readonly kind: 'review'
  /** The pair to review; null for a reminder that does not say (sent before it carried one): the pair the app is on. */
  readonly pair: string | null
}

/** What the app was opened for (`useKitLaunchParams().target`); null when it was opened plainly, or for something this app does not know. */
export function landingOf(target: string | undefined): Landing | null {
  if (target === REVIEW_TODAY_TARGET) return { kind: 'review', pair: null }
  const prefix = `${REVIEW_TODAY_TARGET}@`
  if (target === undefined || !target.startsWith(prefix)) return null
  const pair = target.slice(prefix.length)
  return splitPair(pair) === null ? null : { kind: 'review', pair }
}
