/**
 * The packs installed on this hub: a folder with `manifest.json` and one file per direction. A pack is
 * opened only when it is a file the hub can name: the one the folder's manifest stamps, or the one this
 * version of the addon pins (`pinned.ts`), by size and SHA-256. Anything else is left closed and said in
 * the log, and the dictionary answers from our own words with `full: false`.
 *
 * The pinned stamp is what makes an installation safe to interrupt. Putting a download in place is one
 * rename per pack and then the manifest: a process killed between them leaves a pack the manifest does not
 * stamp yet, which is opened at the next start because it is the pinned file, and the manifest is written
 * again from what was opened. A pack is therefore the old one or the new one at every moment, never
 * neither.
 *
 * The stamp is checked once, at start; an open pack is then watched as `guard.ts` says. While the hub runs
 * the packs change only through `install` and `remove`, one direction at a time and with nothing awaited
 * between closing a pack and opening the one that replaces it: no question finds a direction `absent`
 * because another one is being installed, and the files a download checked are not read whole again.
 */
import { renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import type { Language } from '../../shared/content/common.js'
import type { PackManifest, PackStamp, PinnedPacks } from '../../shared/dictionary/manifest.js'
import { DICTIONARY_SOURCES } from '../../shared/dictionary/sources.js'
import type { PackState, SourcesReply } from '../../shared/dictionary/schema.js'
import { readManifest, sweepOrphans, writeFolderTexts } from './folder.js'
import { guarded, type GuardOptions } from './guard.js'
import { openPack, stampedAs, type PackHandle } from './pack.js'
import { PINNED_PACKS } from './pinned.js'
import type { PackSet } from './service.js'

export interface InstallLog {
  info(message: string): void
  warn(message: string): void
}

export interface InstallOptions extends GuardOptions {
  /** The packs this version of the addon pins; a spec gives its own. */
  readonly pinned?: PinnedPacks
}

/** A checked file to put in place for a direction. */
export interface PackPlacement {
  readonly stamp: PackStamp
  /** The file to rename into place, or null when the file in place is already the stamped one. */
  readonly from: string | null
}

export interface InstalledPacks extends PackSet {
  sources(): SourcesReply
  /** The stamp of the pack that answers for a direction now, or null when none does. */
  stamp(head: Language, target: Language): PackStamp | null
  /**
   * Puts checked files in place, a direction at a time: its open pack is closed, the file renamed, the new
   * pack opened, with nothing awaited in between. A rename that fails leaves that direction on the pack it
   * had, and the error is thrown once every direction was tried.
   */
  install(placements: readonly PackPlacement[]): Promise<void>
  /** Closes the packs of these directions, takes them out of the manifest and deletes their files. */
  remove(directions: readonly (readonly [Language, Language])[]): void
  /** Resolves when no look at a pack file is under way: what a spec waits for. */
  idle(): Promise<void>
  close(): void
}

interface OpenPack {
  readonly raw: PackHandle
  readonly handle: PackHandle
  readonly stamp: PackStamp
}

type ManifestHeader = Omit<PackManifest, 'packs'>
const headerOf = ({ format, source, sourceDate, licence }: PackManifest | PinnedPacks): ManifestHeader => ({ format, source, sourceDate, licence })
const nameOf = (stamp: PackStamp): string => `${stamp.head}-${stamp.target}`
const said = (error: unknown): string => (error instanceof Error ? error.message : String(error))

export async function openInstalledPacks(dir: string, log: InstallLog, options: InstallOptions = {}): Promise<InstalledPacks> {
  const pinned = options.pinned ?? PINNED_PACKS
  const looks = new Set<Promise<void>>()
  const track = (look: Promise<void>): void => {
    looks.add(look)
    void look.finally(() => looks.delete(look))
  }
  const read = readManifest(dir)
  if (read.kind === 'unreadable') log.warn(`the dictionary manifest in ${dir} cannot be read: no pack is opened unless it is one this version of the addon pins`)
  let header: ManifestHeader = read.kind === 'read' ? headerOf(read.manifest) : headerOf(pinned)
  /** What the folder's manifest says, a stamp per direction: rewritten whenever a pack is put in place or removed. */
  const stamped = new Map<string, PackStamp>((read.kind === 'read' ? read.manifest.packs : []).map((stamp) => [nameOf(stamp), stamp]))
  const open = new Map<string, OpenPack>()
  /** The directions whose pack is installed and not answering. */
  const damaged = new Set<string>()
  /** The manifest cannot be read, so what was installed is not known: every direction that is not open is damaged. */
  let unreadable = read.kind === 'unreadable'
  let closed = false

  const shut = (name: string): void => {
    const held = open.get(name)
    if (held === undefined) return
    open.delete(name)
    try {
      held.raw.close()
    } catch {
      // Already closed: nothing is left to release.
    }
  }

  /** Opens the file in place as the pack this stamp names; a file that does not open leaves the direction damaged. */
  const openOne = (stamp: PackStamp): boolean => {
    const name = nameOf(stamp)
    const path = join(dir, stamp.file)
    try {
      const pack = openPack(path)
      if (pack.head !== stamp.head || pack.target !== stamp.target) {
        pack.close()
        damaged.add(name)
        log.warn(`dictionary pack ${stamp.file} is ${pack.head}-${pack.target}, not what its name says: not opened`)
        return false
      }
      const onDamage = (reason: string): void => {
        // A look that returns after the pack was replaced or removed says nothing about the one in place.
        if (open.get(name)?.raw !== pack) return
        shut(name)
        damaged.add(name)
        log.warn(`dictionary pack ${stamp.file} is closed (${reason}): ${name} answers from our own words until the addon is restarted. Replace the packs as the README says (never overwrite an open pack), then restart the addon`)
      }
      open.set(name, { raw: pack, handle: guarded(pack, path, onDamage, options, track), stamp })
      damaged.delete(name)
      log.info(`dictionary pack ${stamp.file} opened (${stamp.entries} entries, source files of ${pack.sourceDate})`)
      return true
    } catch (error) {
      damaged.add(name)
      log.warn(`dictionary pack ${stamp.file} cannot be opened: ${said(error)}`)
      return false
    }
  }

  /** Writes the manifest and the licence text of what the folder holds now. */
  const writeTexts = (): void => {
    for (const held of open.values()) stamped.set(nameOf(held.stamp), held.stamp)
    writeFolderTexts(dir, { ...header, packs: [...stamped.values()] })
    unreadable = false
  }

  // At start: each direction the manifest or the pinned list names, when its file is one of the two.
  let unstamped = false
  const pins = new Map(pinned.packs.map((stamp) => [nameOf(stamp), stamp]))
  for (const name of new Set([...stamped.keys(), ...pins.keys()])) {
    const local = stamped.get(name)
    const pin = pins.get(name)
    const candidates = [local, pin].flatMap((stamp) => (stamp === undefined ? [] : [stamp]))
    const file = candidates[0]?.file
    if (file === undefined) continue
    const found = await stampedAs(join(dir, file), candidates)
    if (found === null) {
      if (local === undefined) continue
      damaged.add(name)
      log.warn(`dictionary pack ${file} is missing or is not the file its manifest stamps: not opened`)
      continue
    }
    if (openOne(found) && found !== local) unstamped = true
  }
  if (read.kind === 'none' && open.size === 0) log.info(`no dictionary pack is installed in ${dir}: the dictionary answers from our own words only`)
  if (unstamped) {
    // An installation was interrupted after a rename: the pinned file is in place and the manifest is behind.
    header = headerOf(pinned)
    try {
      writeTexts()
      log.info(`the dictionary manifest in ${dir} is written again from the packs that were opened`)
    } catch (error) {
      log.warn(`the dictionary manifest in ${dir} cannot be written (${said(error)}): the packs are checked against the pinned list again at the next start`)
    }
  }

  /**
   * A pack file nothing names is deleted: neither open nor stamped, it answers nothing and no removal would
   * find it (a hub killed between the manifest and the deletion of a removed pack leaves one). Not while the
   * manifest cannot be read: what was installed is then not known. At start every pack name is looked at (each
   * was just checked against the manifest and the pinned list); a removal looks only at the names it was asked
   * to remove, so a pinned file somebody placed for another pair while the hub runs is left to be installed.
   */
  const sweep = (only?: ReadonlySet<string>): void => {
    if (unreadable) return
    const kept = new Set([...[...open.values()].map((held) => held.stamp.file), ...[...stamped.values()].map((stamp) => stamp.file)])
    for (const name of sweepOrphans(dir, kept, only)) log.info(`dictionary pack ${name} is named by nothing (not in the manifest, not the pinned file) and is deleted`)
  }
  sweep()

  const stateOf = (head: Language, target: Language): PackState => {
    const name = `${head}-${target}`
    if (open.has(name)) return 'ready'
    return unreadable || damaged.has(name) ? 'damaged' : 'absent'
  }
  const idle = async (): Promise<void> => {
    while (looks.size > 0) await Promise.all(looks)
  }
  return {
    get: (head, target) => open.get(`${head}-${target}`)?.handle ?? null,
    state: stateOf,
    stamp: (head, target) => open.get(`${head}-${target}`)?.stamp ?? null,
    sources: () => ({ sources: [...DICTIONARY_SOURCES], packs: [...open.values()].map((held) => ({ source: header.source, head: held.raw.head, target: held.raw.target, sourceDate: held.raw.sourceDate, entries: held.stamp.entries })) }),
    install: async (placements) => {
      if (closed) throw new Error('the dictionary is closed')
      await idle()
      if (closed) throw new Error('the dictionary is closed')
      // From here to the end nothing is awaited: a direction is never seen between its two packs.
      const failures: unknown[] = []
      for (const { stamp, from } of placements) {
        const name = nameOf(stamp)
        const before = open.get(name)
        if (from === null && before?.stamp.sha256 === stamp.sha256) continue
        shut(name)
        if (from !== null) {
          try {
            renameSync(from, join(dir, stamp.file))
          } catch (error) {
            failures.push(error)
            if (before !== undefined) openOne(before.stamp)
            continue
          }
        }
        openOne(stamp)
      }
      header = headerOf(pinned)
      writeTexts()
      if (failures.length > 0) throw failures[0]
    },
    remove: (directions) => {
      const names = directions.map(([head, target]) => `${head}-${target}`)
      // What is there now, kept so a removal that cannot be written down leaves everything as it was.
      const were = names.map((name) => ({ name, held: open.get(name)?.stamp, stamp: stamped.get(name), damaged: damaged.has(name) }))
      for (const name of names) {
        shut(name)
        damaged.delete(name)
        stamped.delete(name)
      }
      // The manifest first: a process killed before the files go never finds a stamp with no file. A pinned file it finds is opened again at the next start, and the removal is asked again.
      try {
        writeTexts()
      } catch (error) {
        for (const was of were) {
          if (was.stamp !== undefined) stamped.set(was.name, was.stamp)
          if (was.damaged) damaged.add(was.name)
          if (was.held !== undefined) openOne(was.held)
        }
        throw error
      }
      for (const was of were) {
        const file = was.held?.file ?? was.stamp?.file
        if (file !== undefined) rmSync(join(dir, file), { force: true })
      }
      sweep(new Set(names.map((name) => `${name}.sqlite`)))
    },
    idle,
    close: () => {
      closed = true
      for (const name of [...open.keys()]) shut(name)
    },
  }
}
