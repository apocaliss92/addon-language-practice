/** `manifest.json`, beside the packs: what the hub checks before it opens one. */
import { z } from 'zod'
import { LanguageSchema } from '../content/common.js'
import { PACK_FORMAT } from './sources.js'

export const MANIFEST_FILE = 'manifest.json'
export const LICENCE_FILE = 'LICENCE.txt'
export const packFile = (head: string, target: string): string => `${head}-${target}.sqlite`

export const PackStampSchema = z
  .strictObject({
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
  // A direction has one file name: a stamp can never point a direction at the file of another.
  .refine((stamp) => stamp.file === packFile(stamp.head, stamp.target), 'the file name is not the one of its direction')
export type PackStamp = z.infer<typeof PackStampSchema>

const oneStampPerDirection = (packs: readonly PackStamp[]): boolean => new Set(packs.map((pack) => `${pack.head}-${pack.target}`)).size === packs.length

const manifestShape = {
  format: z.literal(PACK_FORMAT),
  source: z.string(),
  /** The date of the source files the packs were built from. */
  sourceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  licence: z.string(),
  /** One pack per direction: a manifest that names one twice is not a manifest. */
  packs: z.array(PackStampSchema).refine(oneStampPerDirection, 'a direction is listed twice'),
}

/** `manifest.json` in a folder of packs: the build's output, and the folder of the hub. */
export const PackManifestSchema = z.strictObject(manifestShape)
export type PackManifest = z.infer<typeof PackManifestSchema>

/**
 * The packs this version of the addon downloads, written in its code by the pack build
 * (`npm run dictionary:build -- --pin`): the manifest of one build and the tag of the release that
 * publishes exactly those files. The hub asks the release for the files only, and takes a file only when
 * it has the size and the SHA-256 written here.
 */
export const PinnedPacksSchema = z.strictObject({ release: z.string().regex(/^[a-z0-9][a-z0-9.-]*$/), ...manifestShape })
export type PinnedPacks = z.infer<typeof PinnedPacksSchema>
