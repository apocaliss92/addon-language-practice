/**
 * The download of the dictionary packs of a pair, as the hub tells it (`dictionary/pack`). The state is
 * the hub's: a phone asks, and reads what the hub is doing whether or not it is the phone that asked.
 */
import { z } from 'zod'
import { PairIdSchema } from '../content/common.js'

/**
 * Why a download did not end with the packs installed. `network`: the place of the packs could not be
 * reached, did not answer in time, or the connection broke; `not-published`: the file is not there;
 * `not-offered`: this version of the addon has no pack for the pair; `insecure`: an address that is not
 * https; `host`: a redirect to a host the packs are not served from; `too-large` / `truncated` / `checksum`: the file is not the one the addon pins; `no-space`: the
 * disk of the hub is full; `disk`: a file could not be written or deleted; `unreadable`: the files are in
 * place and the hub cannot open them.
 */
export const PACK_FAILURES = ['network', 'not-published', 'not-offered', 'insecure', 'host', 'too-large', 'truncated', 'checksum', 'no-space', 'disk', 'unreadable'] as const
export const PackFailureSchema = z.enum(PACK_FAILURES)
export type PackFailure = z.infer<typeof PackFailureSchema>

export const PackJobSchema = z.discriminatedUnion('kind', [
  /** Nobody asked, or the last request is over. */
  z.object({ kind: z.literal('idle') }),
  /** The hub is looking at the files it holds. */
  z.object({ kind: z.literal('looking') }),
  /** What a download would fetch: asked of a person before anything large moves. Zero when the files are on the hub and only need installing. */
  z.object({ kind: z.literal('offered'), bytes: z.number().int().min(0) }),
  z.object({ kind: z.literal('running'), received: z.number().int().min(0), bytes: z.number().int().min(0) }),
  /** It is over: asking again starts afresh (`offer`), and `cancel` puts the failure away. */
  z.object({ kind: z.literal('failed'), reason: PackFailureSchema }),
])
export type PackJob = z.infer<typeof PackJobSchema>

/** What the hub holds and does for a pair, the same for whoever asks. */
export const PackProgressSchema = z.object({
  pair: z.string(),
  /** Both directions of the pair answer from a pack. */
  installed: z.boolean(),
  /** A pack of the pair answers and is not the one this version of the addon pins: a newer one can be downloaded, and the installed one answers until it is in place. */
  update: z.boolean(),
  job: PackJobSchema,
})
export type PackProgress = z.infer<typeof PackProgressSchema>

/** `dictionary/pack` as it answers one caller: the progress, and whether this caller may remove the packs (an administrator). */
export const PackStatusSchema = PackProgressSchema.extend({ canRemove: z.boolean() })
export type PackStatus = z.infer<typeof PackStatusSchema>

/** `remove` deletes the installed packs of the pair: an administrator's, refused to anyone else. Every other step is any signed-in person's. */
export const PACK_ACTIONS = ['offer', 'download', 'cancel', 'remove'] as const
export const PackAskSchema = z.object({ pair: PairIdSchema, action: z.enum(PACK_ACTIONS) })
export type PackAsk = z.infer<typeof PackAskSchema>
export type PackAction = PackAsk['action']
