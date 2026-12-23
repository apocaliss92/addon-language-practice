/**
 * The download of the dictionary packs of a pair, as the hub tells it (`dictionary/pack`). The state is
 * the hub's: a phone asks, and reads what the hub is doing whether or not it is the phone that asked.
 */
import { z } from 'zod'
import { PairIdSchema } from '../content/common.js'

/**
 * Why a download did not end with the packs installed. `network`: the release could not be reached or the
 * connection broke; `not-published`: the release or the file is not there; `manifest`: the release's
 * manifest cannot be read; `not-offered`: the release has no pack for the pair; `insecure`: an address that
 * is not https; `too-large` / `truncated` / `checksum`: the file is not the one the manifest stamps;
 * `no-space`: the disk of the hub is full; `disk`: the file could not be written; `unreadable`: the files
 * are in place and the hub cannot open them.
 */
export const PACK_FAILURES = ['network', 'not-published', 'manifest', 'not-offered', 'insecure', 'too-large', 'truncated', 'checksum', 'no-space', 'disk', 'unreadable'] as const
export const PackFailureSchema = z.enum(PACK_FAILURES)
export type PackFailure = z.infer<typeof PackFailureSchema>

export const PackJobSchema = z.discriminatedUnion('kind', [
  /** Nobody asked, or the last request is over. */
  z.object({ kind: z.literal('idle') }),
  /** The hub is reading the release's manifest. */
  z.object({ kind: z.literal('looking') }),
  /** What a download would fetch: asked of a person before anything large moves. Zero when the files are on the hub and only need installing. */
  z.object({ kind: z.literal('offered'), bytes: z.number().int().min(0) }),
  z.object({ kind: z.literal('running'), received: z.number().int().min(0), bytes: z.number().int().min(0) }),
  /** `step` says what to ask again. */
  z.object({ kind: z.literal('failed'), step: z.enum(['offer', 'download']), reason: PackFailureSchema }),
])
export type PackJob = z.infer<typeof PackJobSchema>

export const PackStatusSchema = z.object({
  pair: z.string(),
  /** Both directions of the pair answer from a pack. */
  installed: z.boolean(),
  job: PackJobSchema,
})
export type PackStatus = z.infer<typeof PackStatusSchema>

export const PACK_ACTIONS = ['offer', 'download', 'cancel'] as const
export const PackAskSchema = z.object({ pair: PairIdSchema, action: z.enum(PACK_ACTIONS) })
export type PackAsk = z.infer<typeof PackAskSchema>
export type PackAction = PackAsk['action']
