/**
 * What a notification opens in the app. A target travels as `<kind>:<value>`: the shell checks the kind against
 * what the app declares (`acceptsTargets`), the app reads the value.
 */
export const LANDING_KINDS = ['review'] as const

/** The day's review: what a tap on the study reminder opens. */
export const REVIEW_TODAY_TARGET = 'review:today'

/** The day's review of one language pair (`review:today@it-de`): the pair the reminder asked about, whatever the app is on. */
export const reviewTargetOf = (pair: string): string => `${REVIEW_TODAY_TARGET}@${pair}`
