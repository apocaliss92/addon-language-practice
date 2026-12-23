/**
 * The packs installed on this hub: a folder with `manifest.json` and one file per direction. A pack is
 * opened only when it is the file the manifest stamps (size and SHA-256); anything else is left closed and
 * said in the log, and the dictionary answers from our own words with `full: false`.
 *
 * The stamp is checked once, at start. After that a pack is watched two ways, and either one closes its
 * direction for good (until the addon restarts), with one warning, while the searches go on from our own
 * words: a statement or a row that fails, and the file's size, date or inode changing on disk. The file is
 * looked at off the question's path: a question starts one `stat` when the last look started at least
 * `checkEveryMs` ago and none is under way, and is answered without waiting for it, so no keystroke waits
 * for the disk. Nothing looks at the file between questions. A pack overwritten in place therefore still
 * answers the questions that arrive before the next look is due, the question that starts that look, and
 * those that arrive until its `stat` returns; the direction closes then, however long after the overwrite
 * that is. What a `stat` cannot see, a file rewritten with the same size and date, is left to the first
 * statement that fails.
 */
import { readFileSync, statSync } from 'node:fs'
import { stat } from 'node:fs/promises'
import { join } from 'node:path'
import type { Language } from '../../shared/content/common.js'
import { MANIFEST_FILE, PackManifestSchema, type PackManifest } from '../../shared/dictionary/manifest.js'
import { DICTIONARY_SOURCES } from '../../shared/dictionary/sources.js'
import type { PackState, SourcesReply } from '../../shared/dictionary/schema.js'
import { openPack, packMatches, PackDamaged, type PackHandle } from './pack.js'
import type { PackSet } from './service.js'

export interface InstalledPacks extends PackSet {
  sources(): SourcesReply
  /** Resolves when no look at a pack file is under way: what a spec waits for. */
  idle(): Promise<void>
  close(): void
}

export interface InstallLog {
  info(message: string): void
  warn(message: string): void
}

export interface InstallOptions {
  /** The least time between two looks at one pack file. */
  readonly checkEveryMs?: number
  /** Told at every look: what a spec counts. */
  readonly onCheck?: () => void
}

const CHECK_EVERY_MS = 2000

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
function guarded(inner: PackHandle, path: string, onDamage: (reason: string) => void, options: InstallOptions, track: (look: Promise<void>) => void): PackHandle {
  // Once, when the pack is opened: the only look that is waited for.
  const opened = markOf(path)
  const every = options.checkEveryMs ?? CHECK_EVERY_MS
  let broken = false
  let looking = false
  let looked = Number.NEGATIVE_INFINITY
  const damage = (reason: string): void => {
    if (broken) return
    broken = true
    onDamage(reason)
  }
  const fail = (reason: string): never => {
    damage(reason)
    throw new PackDamaged(reason)
  }
  const look = (): void => {
    const now = Date.now()
    if (looking || now - looked < every) return
    looked = now
    looking = true
    options.onCheck?.()
    track(
      stat(path).then(
        (found): FileMark | null => ({ size: found.size, mtimeMs: found.mtimeMs, ino: found.ino }),
        () => null,
      ).then((mark) => {
        looking = false
        if (opened === null || mark === null || mark.size !== opened.size || mark.mtimeMs !== opened.mtimeMs || mark.ino !== opened.ino) damage('the file changed on disk while it was open')
      }),
    )
  }
  const ask = <T>(run: () => T): T => {
    if (broken) return fail('closed')
    look()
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
    byPrefix: (fold, limit, offset) => ask(() => inner.byPrefix(fold, limit, offset)),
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
  const looks = new Set<Promise<void>>()
  const track = (look: Promise<void>): void => {
    looks.add(look)
    void look.finally(() => looks.delete(look))
  }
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
      open.set(name, guarded(pack, path, onDamage, options, track))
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
    idle: async () => {
      while (looks.size > 0) await Promise.all(looks)
    },
    close: () => {
      for (const pack of open.values()) pack.close()
      open.clear()
    },
  }
}

export interface PackHolder extends InstalledPacks {
  /**
   * Replaces files of the folder under the open packs: the packs are closed once no look at them is under
   * way, `swap` runs (renames only, nothing is awaited), and the folder is opened again. One at a time. In
   * between the dictionary answers from our own words (`absent`): no question reads a file being replaced.
   */
  reload(swap: () => void): Promise<void>
}

/** The installed packs, held so that a download can put new files in place without a restart. */
export async function holdInstalledPacks(dir: string, log: InstallLog, options: InstallOptions = {}): Promise<PackHolder> {
  let current: InstalledPacks | null = await openInstalledPacks(dir, log, options)
  let closed = false
  let queue: Promise<void> = Promise.resolve()
  return {
    get: (head, target) => current?.get(head, target) ?? null,
    state: (head, target) => current?.state(head, target) ?? 'absent',
    sources: () => current?.sources() ?? { sources: [...DICTIONARY_SOURCES], packs: [] },
    idle: async () => {
      await queue
      await current?.idle()
    },
    close: () => {
      closed = true
      current?.close()
      current = null
    },
    reload: (swap) => {
      const run = queue.then(async () => {
        if (closed) throw new Error('the dictionary is closed')
        await current?.idle()
        // From here to the reopening nothing is awaited before the files are in place.
        current?.close()
        current = null
        try {
          swap()
        } finally {
          const opened = await openInstalledPacks(dir, log, options)
          if (closed) opened.close()
          else current = opened
        }
      })
      queue = run.catch(() => undefined)
      return run
    },
  }
}
