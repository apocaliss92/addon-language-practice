/**
 * Pins a build of the packs in the addon's code: reads the `manifest.json` the build wrote, checks every
 * pack file of the folder against it (size and SHA-256), and gives the list the hub downloads by
 * (`src/hub/dictionary/data/pinned-packs.json`). A folder whose files are not the ones its manifest stamps
 * is refused: what is pinned is what is on disk, never what a manifest only says.
 */
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { MANIFEST_FILE, PackManifestSchema, PinnedPacksSchema, type PinnedPacks } from '../shared/dictionary/manifest.js'

export class PinRefused extends Error {}

export function pinOf(folder: string, release: string): PinnedPacks {
  let text: string
  try {
    text = readFileSync(join(folder, MANIFEST_FILE), 'utf8')
  } catch {
    throw new PinRefused(`${folder} has no ${MANIFEST_FILE}: build the packs first`)
  }
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new PinRefused(`the ${MANIFEST_FILE} of ${folder} is not JSON`)
  }
  const manifest = PackManifestSchema.safeParse(raw)
  if (!manifest.success) throw new PinRefused(`the ${MANIFEST_FILE} of ${folder} is not a manifest: ${manifest.error.issues[0]?.message ?? 'unreadable'}`)
  for (const stamp of manifest.data.packs) {
    let bytes: Buffer
    try {
      bytes = readFileSync(join(folder, stamp.file))
    } catch {
      throw new PinRefused(`${stamp.file} is in the manifest and not in ${folder}`)
    }
    if (bytes.length !== stamp.bytes) throw new PinRefused(`${stamp.file} is ${bytes.length} bytes and its manifest stamps ${stamp.bytes}`)
    if (createHash('sha256').update(bytes).digest('hex') !== stamp.sha256) throw new PinRefused(`${stamp.file} is not the file its manifest stamps`)
  }
  const pinned = PinnedPacksSchema.safeParse({ release, ...manifest.data })
  if (!pinned.success) throw new PinRefused(`${release} is not a release tag (lower-case letters, digits, dots and dashes)`)
  return pinned.data
}

/** The pinned list as the file of the addon holds it. */
export const pinText = (pinned: PinnedPacks): string => `${JSON.stringify(pinned, null, 2)}\n`
