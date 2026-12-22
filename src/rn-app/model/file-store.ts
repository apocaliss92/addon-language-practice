/**
 * Where the course files live on the phone: the kit's file store (device storage for files, 1 MB a file and
 * 20 MB for the app), not the key-value store, whose values are capped far below a unit. Absent on the web
 * viewer, where the app reads everything online and shows no download entry.
 */
import type { KitFiles } from '@dominevo/viewer-kit'

/** Why a write did not land: over the one-file limit, over the file-count limit, no room left (the app's quota or the disk), or any other failure. */
export type WriteFailure = 'too-large' | 'too-many-files' | 'quota' | 'io-error'

export class FileStoreError extends Error {
  constructor(readonly reason: WriteFailure) {
    super(`the phone refused the file: ${reason}`)
    this.name = 'FileStoreError'
  }
}

function failureOf(reason: string): WriteFailure {
  if (reason === 'too-large' || reason === 'too-many-files') return reason
  return reason === 'quota-exceeded' || reason === 'disk-full' ? 'quota' : 'io-error'
}

export interface FileStore {
  /** The names of the files held. */
  list(): Promise<readonly string[]>
  has(name: string): Promise<boolean>
  /** The text, or null when there is no such file; any other failure throws. */
  read(name: string): Promise<string | null>
  /** Throws a `FileStoreError` naming the reason when the host refuses (no space, over the limits). */
  write(name: string, text: string): Promise<void>
  remove(name: string): Promise<void>
}

/** The interface over the kit's files, or null when this host has no file system. */
export function fileStoreOf(files: KitFiles): FileStore | null {
  if (!files.availability.available) return null
  return {
    async has(name) {
      const read = await files.read(name)
      if (read.ok) return true
      if (read.reason === 'not-found') return false
      throw new Error(`could not look for ${name}: ${read.reason}`)
    },
    async read(name) {
      const read = await files.read(name)
      if (read.ok) return read.text
      if (read.reason === 'not-found') return null
      throw new Error(`could not read ${name}: ${read.reason}`)
    },
    async write(name, text) {
      const written = await files.write(name, text)
      if (!written.ok) throw new FileStoreError(failureOf(written.reason))
    },
    async list() {
      const listed = await files.list()
      if (!listed.ok) throw new Error(`could not list the files: ${listed.reason}`)
      return listed.files.map((f) => f.name)
    },
    async remove(name) {
      const removed = await files.remove(name)
      if (!removed.ok) throw new Error(`could not remove ${name}: ${removed.reason}`)
    },
  }
}
