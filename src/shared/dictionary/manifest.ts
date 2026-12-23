/** `manifest.json`, beside the packs: what the hub checks before it opens one. */
import { z } from 'zod'
import { LanguageSchema } from '../content/common.js'
import { PACK_FORMAT } from './sources.js'

export const PackStampSchema = z.strictObject({
  /** The file name, beside the manifest: `de-it.sqlite`. */
  file: z.string().regex(/^[a-z]{2}-[a-z]{2}\.sqlite$/),
  /** The language of the headwords, and the language they are translated into. */
  head: LanguageSchema,
  target: LanguageSchema,
  bytes: z.number().int().min(1),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  entries: z.number().int().min(0),
  forms: z.number().int().min(0),
})
export type PackStamp = z.infer<typeof PackStampSchema>

export const PackManifestSchema = z.strictObject({
  format: z.literal(PACK_FORMAT),
  source: z.string(),
  /** The date of the source files the packs were built from. */
  sourceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  licence: z.string(),
  /** One pack per direction: a manifest that names one twice is not a manifest. */
  packs: z.array(PackStampSchema).refine((packs) => new Set(packs.map((pack) => `${pack.head}-${pack.target}`)).size === packs.length, 'a direction is listed twice'),
})
export type PackManifest = z.infer<typeof PackManifestSchema>

export const MANIFEST_FILE = 'manifest.json'
export const LICENCE_FILE = 'LICENCE.txt'
export const packFile = (head: string, target: string): string => `${head}-${target}.sqlite`
