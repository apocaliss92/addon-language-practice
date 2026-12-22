import { useMemo, useRef } from 'react'
import { useKitFiles } from '@dominevo/viewer-kit'
import { fileStoreOf, type FileStore } from './model/file-store.js'

/** The app's file store; null on a host without files. Stable for as long as that availability does not change. */
export function useFileStore(namespace: string): FileStore | null {
  const files = useKitFiles(namespace)
  const latest = useRef(files)
  latest.current = files
  const available = files.availability.available
  return useMemo(() => {
    if (!available) return null
    // The kit's object is a new value each render; the store always calls the latest one.
    return fileStoreOf({
      availability: files.availability,
      write: (name, text) => latest.current.write(name, text),
      read: (name) => latest.current.read(name),
      remove: (name) => latest.current.remove(name),
      list: () => latest.current.list(),
      usage: () => latest.current.usage(),
    })
  }, [available])
}
