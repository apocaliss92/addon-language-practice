/**
 * The packs installed on this hub: a folder with `manifest.json` and one file per direction. A pack is
 * opened only when it is the file the manifest stamps (size and SHA-256); anything else is left closed and
 * said in the log, and the dictionary answers from our own words with `full: false`.
 *
 * The stamp is checked once, at start. After that a pack is watched two ways, and either one closes its
 * direction for good (until the addon restarts), with one warning, while the searches go on from our own
 * words: a statement or a row that fails, and the file's size, date or inode changing on disk (looked at
 * no more than once every `PACK_RECHECK_MS`). A pack overwritten in place would otherwise go on answering
 * under the old name with the other file's words.
 */
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { Language } from '../../shared/content/common.js'
import { MANIFEST_FILE, PackManifestSchema, type PackManifest } from '../../shared/dictionary/manifest.js'
import { DICTIONARY_SOURCES } from '../../shared/dictionary/sources.js'
import type { PackState, SourcesReply } from '../../shared/dictionary/schema.js'
import { openPack, packMatches, PackDamaged, type PackHandle } from './pack.js'
import type { PackSet } from './service.js'

export interface InstalledPacks extends PackSet {
  sources(): SourcesReply
  close(): void
}

export interface InstallLog {
  info(message: string): void
  warn(message: string): void
}

/** How often, at most, an open pack's file is looked at again. */
export const PACK_RECHECK_MS = 5000

export interface InstallOptions {
  /** The clock the re-check interval is counted on. */
  readonly now?: () => number
}

interface FileMark {
  readonly size: number
  readonly mtimeMs: number
  readonly ino: number
}

function markOf(path: string): FileMark | null {
  try {
    const stat = statSync(path)
    return { size: stat.size, mtimeMs: stat.mtimeMs, ino: stat.ino }
  } catch {
    return null
  }
}

/**
 * A pack that closes itself the first time it cannot be trusted: `onDamage` is told why once, and that
 * call and every later one throw `PackDamaged`.
 */
function guarded(inner: PackHandle, path: string, now: () => number, onDamage: (reason: string) => void): PackHandle {
  const opened = markOf(path)
  let checkedAt = now()
  let broken = false
  const fail = (reason: string): never => {
    if (!broken) {
      broken = true
      onDamage(reason)
    }
    throw new PackDamaged(reason)
  }
  const ask = <T>(run: () => T): T => {
    if (broken) return fail('closed')
    if (now() - checkedAt >= PACK_RECHECK_MS) {
      checkedAt = now()
      const mark = markOf(path)
      if (opened === null || mark === null || mark.size !== opened.size || mark.mtimeMs !== opened.mtimeMs || mark.ino !== opened.ino) return fail('the file changed on disk while it was open')
    }
    try {
      return run()
    } catch (error) {
      return fail(`it cannot be read: ${error instanceof Error ? error.message.split('\n')[0] : String(error)}`)
    }
  }
  return {
    head: inner.head,
    target: inner.target,
    sourceDate: inner.sourceDate,
    inflected: inner.inflected,
    byFolds: (folds, limit) => ask(() => inner.byFolds(folds, limit)),
    byForms: (folds, limit) => ask(() => inner.byForms(folds, limit)),
    byPrefix: (folds, limit, offset) => ask(() => inner.byPrefix(folds, limit, offset)),
    byKey: (key) => ask(() => inner.byKey(key)),
    formFolds: (id) => ask(() => inner.formFolds(id)),
    statementsRun: () => inner.statementsRun(),
    close: () => inner.close(),
  }
}

type ManifestRead = { readonly kind: 'none' } | { readonly kind: 'unreadable' } | { readonly kind: 'read'; readonly manifest: PackManifest }

function readManifest(dir: string, log: InstallLog): ManifestRead {
  let text: string
  try {
    text = readFileSync(join(dir, MANIFEST_FILE), 'utf8')
  } catch {
    log.info(`no dictionary pack is installed in ${dir}: the dictionary answers from our own words only`)
    return { kind: 'none' }
  }
  try {
    const parsed = PackManifestSchema.safeParse(JSON.parse(text))
    if (parsed.success) return { kind: 'read', manifest: parsed.data }
  } catch {
    // Falls through to the same warning as a manifest of another shape.
  }
  log.warn(`the dictionary manifest in ${dir} cannot be read: no pack is opened`)
  return { kind: 'unreadable' }
}

export async function openInstalledPacks(dir: string, log: InstallLog, options: InstallOptions = {}): Promise<InstalledPacks> {
  const now = options.now ?? Date.now
  const read = readManifest(dir, log)
  const manifest = read.kind === 'read' ? read.manifest : null
  const open = new Map<string, PackHandle>()
  /** The directions whose pack is installed and not answering. */
  const damaged = new Set<string>()
  let listed: SourcesReply['packs'] = []
  for (const stamp of manifest?.packs ?? []) {
    const path = join(dir, stamp.file)
    const name = `${stamp.head}-${stamp.target}`
    if (!(await packMatches(path, stamp))) {
      damaged.add(name)
      log.warn(`dictionary pack ${stamp.file} is missing or is not the file its manifest stamps: not opened`)
      continue
    }
    try {
      const pack = openPack(path)
      if (pack.head !== stamp.head || pack.target !== stamp.target) {
        pack.close()
        damaged.add(name)
        log.warn(`dictionary pack ${stamp.file} is ${pack.head}-${pack.target}, not what its manifest says: not opened`)
        continue
      }
      const onDamage = (reason: string): void => {
        open.delete(name)
        damaged.add(name)
        listed = listed.filter((entry) => !(entry.head === pack.head && entry.target === pack.target))
        try {
          pack.close()
        } catch {
          // Already closed: nothing is left to release.
        }
        log.warn(`dictionary pack ${stamp.file} is closed (${reason}): ${name} answers from our own words until the addon is restarted. Replace the packs as the README says (never overwrite an open pack), then restart the addon`)
      }
      open.set(name, guarded(pack, path, now, onDamage))
      listed.push({ source: manifest?.source ?? '', head: pack.head, target: pack.target, sourceDate: pack.sourceDate, entries: stamp.entries })
      log.info(`dictionary pack ${stamp.file} opened (${stamp.entries} entries, source files of ${pack.sourceDate})`)
    } catch (error) {
      damaged.add(name)
      log.warn(`dictionary pack ${stamp.file} cannot be opened: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  const stateOf = (head: Language, target: Language): PackState => {
    const name = `${head}-${target}`
    if (open.has(name)) return 'ready'
    return read.kind === 'unreadable' || damaged.has(name) ? 'damaged' : 'absent'
  }
  return {
    get: (head: Language, target: Language) => open.get(`${head}-${target}`) ?? null,
    state: stateOf,
    sources: () => ({ sources: [...DICTIONARY_SOURCES], packs: [...listed] }),
    close: () => {
      for (const pack of open.values()) pack.close()
      open.clear()
    },
  }
}
