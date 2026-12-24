/**
 * What the hub answers when asked for a pair's progress, read as the phone understands it. The answer of an
 * older hub is still an answer: what it does not say (which operations it takes, how many review activities
 * it knew) stays unsaid here, so the sync can tell "the hub chose this" from "the hub never heard of it".
 */
import { z } from 'zod'
import { readProgress } from './progress-read.js'
import type { Progress } from './progress.js'
import type { FetchedProgress } from './sync.js'

const ProgressAnswerSchema = z.object({
  progress: z.unknown(),
  notModified: z.boolean(),
  /** The kinds of operation this hub takes; a hub from before it said so leaves it out. Anything unreadable counts as left out. */
  takes: z.array(z.string()).optional().catch(undefined),
})

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

/** The document as read, without a count of activities the answer never gave: reading alone would fill in this version's. */
function asAnswered(read: Progress, raw: unknown): Progress {
  if (isRecord(raw) && typeof raw['activitiesKnown'] === 'number') return read
  const { activitiesKnown: _filledIn, ...rest } = read
  return rest
}

export function fetchedFrom(raw: unknown, pair: string, now: Date, deviceZone: string): FetchedProgress {
  const answer = ProgressAnswerSchema.parse(raw)
  const takes = answer.takes === undefined ? {} : { takes: answer.takes }
  if (answer.notModified) return { progress: null, notModified: true, ...takes }
  const read = answer.progress === null || answer.progress === undefined ? null : readProgress(answer.progress, pair, now, deviceZone)
  return { progress: read === null ? null : asAnswered(read.progress, answer.progress), notModified: false, ...takes }
}
