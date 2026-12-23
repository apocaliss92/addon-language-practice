/**
 * The two text files of the folder of the packs: `manifest.json`, which says what each installed file is,
 * and `LICENCE.txt`. Both are written whole to a partial file and renamed, so a process killed half-way
 * leaves the file that was there.
 */
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { LICENCE_FILE, MANIFEST_FILE, PackManifestSchema, type PackManifest } from '../../shared/dictionary/manifest.js'
import { packLicenceText } from '../../shared/dictionary/sources.js'

export const PART_SUFFIX = '.part'

export type ManifestRead = { readonly kind: 'none' } | { readonly kind: 'unreadable' } | { readonly kind: 'read'; readonly manifest: PackManifest }

export function readManifest(dir: string): ManifestRead {
  let text: string
  try {
    text = readFileSync(join(dir, MANIFEST_FILE), 'utf8')
  } catch {
    return { kind: 'none' }
  }
  try {
    const parsed = PackManifestSchema.safeParse(JSON.parse(text))
    if (parsed.success) return { kind: 'read', manifest: parsed.data }
  } catch {
    // Falls through: not JSON reads like a manifest of another shape.
  }
  return { kind: 'unreadable' }
}

const replace = (dir: string, file: string, text: string): void => {
  const part = join(dir, `${file}${PART_SUFFIX}`)
  writeFileSync(part, text)
  renameSync(part, join(dir, file))
}

/** Writes what the folder holds now: the licence text first, the manifest last. */
export function writeFolderTexts(dir: string, manifest: PackManifest): void {
  replace(dir, LICENCE_FILE, packLicenceText(manifest.packs.map((pack) => `${pack.head}-${pack.target}`).join(', '), manifest.sourceDate))
  replace(dir, MANIFEST_FILE, `${JSON.stringify(manifest, null, 2)}\n`)
}
