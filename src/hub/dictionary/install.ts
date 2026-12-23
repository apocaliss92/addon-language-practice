/**
 * The packs installed on this hub: a folder with `manifest.json` and one file per direction. A pack is
 * opened only when it is the file the manifest stamps (size and SHA-256); anything else is left closed and
 * said in the log, and the dictionary answers from our own words with `full: false`.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Language } from '../../shared/content/common.js'
import { MANIFEST_FILE, PackManifestSchema, type PackManifest } from '../../shared/dictionary/manifest.js'
import { DICTIONARY_SOURCES } from '../../shared/dictionary/sources.js'
import type { SourcesReply } from '../../shared/dictionary/schema.js'
import { openPack, packMatches, type PackHandle } from './pack.js'
import type { PackSet } from './service.js'

export interface InstalledPacks extends PackSet {
  sources(): SourcesReply
  close(): void
}

export interface InstallLog {
  info(message: string): void
  warn(message: string): void
}

function readManifest(dir: string, log: InstallLog): PackManifest | null {
  let text: string
  try {
    text = readFileSync(join(dir, MANIFEST_FILE), 'utf8')
  } catch {
    log.info(`no dictionary pack is installed in ${dir}: the dictionary answers from our own words only`)
    return null
  }
  try {
    const parsed = PackManifestSchema.safeParse(JSON.parse(text))
    if (parsed.success) return parsed.data
  } catch {
    // Falls through to the same warning as a manifest of another shape.
  }
  log.warn(`the dictionary manifest in ${dir} cannot be read: no pack is opened`)
  return null
}

export async function openInstalledPacks(dir: string, log: InstallLog): Promise<InstalledPacks> {
  const manifest = readManifest(dir, log)
  const open = new Map<string, PackHandle>()
  const listed: SourcesReply['packs'] = []
  for (const stamp of manifest?.packs ?? []) {
    const path = join(dir, stamp.file)
    if (!(await packMatches(path, stamp))) {
      log.warn(`dictionary pack ${stamp.file} is missing or is not the file its manifest stamps: not opened`)
      continue
    }
    try {
      const pack = openPack(path)
      if (pack.head !== stamp.head || pack.target !== stamp.target) {
        pack.close()
        log.warn(`dictionary pack ${stamp.file} is ${pack.head}-${pack.target}, not what its manifest says: not opened`)
        continue
      }
      open.set(`${pack.head}-${pack.target}`, pack)
      listed.push({ source: manifest?.source ?? '', head: pack.head, target: pack.target, sourceDate: pack.sourceDate, entries: stamp.entries })
      log.info(`dictionary pack ${stamp.file} opened (${stamp.entries} entries, source files of ${pack.sourceDate})`)
    } catch (error) {
      log.warn(`dictionary pack ${stamp.file} cannot be opened: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  return {
    get: (head: Language, target: Language) => open.get(`${head}-${target}`) ?? null,
    sources: () => ({ sources: [...DICTIONARY_SOURCES], packs: listed }),
    close: () => {
      for (const pack of open.values()) pack.close()
      open.clear()
    },
  }
}
