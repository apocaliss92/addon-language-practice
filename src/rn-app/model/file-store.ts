/**
 * Where a downloaded unit or idiom file would live, once the viewer kit offers a file store (device
 * storage for files, not the key-value store: a key-value value is capped, and a course is far bigger).
 * There is no implementation yet, so the app reads everything online and shows no download entry.
 */
export interface FileStore {
  has(name: string): Promise<boolean>
  read(name: string): Promise<string | null>
  write(name: string, text: string): Promise<void>
  remove(name: string): Promise<void>
}

/** The kit's file store, or null while it has none. A download entry is shown only when this is not null. */
export function useFileStore(): FileStore | null {
  return null
}
