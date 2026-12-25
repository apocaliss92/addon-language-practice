/**
 * An answer given inside a study reminder, applied to the learner's progress. It writes exactly what the app's own
 * review writes for the same answer, so a word guessed in a notification and a word rated in the app are one thing:
 *
 * - a word: the card is reviewed (right is "good", wrong is "again"), the day counts as practised, and the day
 *   keeps the card's marker;
 * - a sentence: the mistakes list takes the answer, the day counts as practised and keeps the sentence's marker.
 *   No card moves.
 *
 * What was already reviewed that local day, or since the question was asked, is left alone: the app got there first.
 */
import { RATING } from './fsrs.js'
import { markerText, parseMarker } from './markers.js'
import { completeReview, dayKey, isCardShown, recordAnswer, reviewWord, type Progress } from './progress.js'

export type NotificationReviewKind = 'word' | 'sentence'

export interface NotificationReview {
  readonly kind: NotificationReviewKind
  /** The review card of a word, or the sentence card. */
  readonly cardId: string
  /** The lesson of a sentence: its run is part of the day's marker. */
  readonly lessonId?: string
  readonly right: boolean
  /** The wrong word the learner picked in a sentence, when it is known. */
  readonly shown?: string
  /** When the reminder with this question was raised. */
  readonly askedAt: Date
  /** When the answer was given. */
  readonly at: Date
}

export type NotificationReviewResult =
  | { readonly status: 'apply'; readonly progress: Progress }
  /** The word has no card any more (or its dictionary word left the review). */
  | { readonly status: 'no-card' }
  /** Reviewed on the local day of the answer or later, or since the question was asked. */
  | { readonly status: 'reviewed-today' }

/** Whether a sentence card was answered on `day`, in the app or in a notification. */
export function sentenceAnsweredOn(progress: Pick<Progress, 'daily'>, day: string, cardId: string): boolean {
  return (progress.daily[day] ?? []).some((text) => {
    const marker = parseMarker(text)
    return marker !== null && marker.kind !== 'card' && marker.id === cardId
  })
}

/**
 * Whether a sentence card was answered since it was asked. A day marker has no time, but a sentence answered on a day
 * is not asked again on it (`quizSteps`), so a marker of the day it was asked on is of an answer that came after.
 */
function sentenceAnsweredSince(progress: Pick<Progress, 'daily'>, askedOn: string, cardId: string): boolean {
  return Object.keys(progress.daily).some((day) => day >= askedOn && sentenceAnsweredOn(progress, day, cardId))
}

function reviewedWord(progress: Progress, review: NotificationReview, zone: string, day: string): NotificationReviewResult {
  const card = progress.cards[review.cardId]
  if (card === undefined || !isCardShown(progress, review.cardId)) return { status: 'no-card' }
  const last = card.lastReview === null ? null : new Date(card.lastReview)
  if (last !== null && (dayKey(last, zone) >= day || last >= review.askedAt)) return { status: 'reviewed-today' }
  const marker = markerText({ kind: 'card', id: review.cardId, run: 0 })
  const rated = reviewWord(progress, review.cardId, review.right ? RATING.good : RATING.again, review.at, zone)
  return { status: 'apply', progress: completeReview(rated, day, marker === null ? [] : [marker], review.at) }
}

function reviewedSentence(progress: Progress, review: NotificationReview, zone: string, day: string): NotificationReviewResult {
  const askedOn = dayKey(review.askedAt, zone)
  if (sentenceAnsweredSince(progress, askedOn < day ? askedOn : day, review.cardId)) return { status: 'reviewed-today' }
  const outcome = review.right ? 'right' : 'wrong'
  const run = review.lessonId === undefined ? 0 : (progress.completed[review.lessonId]?.run ?? 0)
  const marker = markerText({ kind: outcome, id: review.cardId, run })
  const answered = recordAnswer(progress, review.cardId, outcome, review.right ? null : (review.shown ?? null), review.at, zone)
  return { status: 'apply', progress: completeReview(answered, day, marker === null ? [] : [marker], review.at) }
}

/** The progress after the answer, or why nothing is written. The day is the learner's own (the zone of their reminder). */
export function reviewFromNotification(progress: Progress, review: NotificationReview): NotificationReviewResult {
  const zone = progress.reminder.timeZone
  const day = dayKey(review.at, zone)
  return review.kind === 'word' ? reviewedWord(progress, review, zone, day) : reviewedSentence(progress, review, zone, day)
}
