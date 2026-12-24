/**
 * What a notification opens in the app. A target travels as `<kind>:<value>`: the shell checks the kind against
 * what the app declares (`acceptsTargets`), the app reads the value.
 */
export const LANDING_KINDS = ['review'] as const

/** The day's review: what a tap on the study reminder opens. */
export const REVIEW_TODAY_TARGET = 'review:today'
