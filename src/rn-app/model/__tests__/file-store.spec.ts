import { describe, expect, it } from 'vitest'
import type { KitFiles } from '@dominevo/viewer-kit'
import { fileStoreOf } from '../file-store.js'

function fakeFiles(over: Partial<KitFiles> = {}): KitFiles {
  const files = new Map<string, string>()
  return {
    availability: { available: true, maxFileBytes: 1_000_000, maxTotalBytes: 20_000_000 },
    write: async (name, text) => (files.set(name, text), { ok: true, bytes: text.length }),
    read: async (name) => {
      const text = files.get(name)
      return text === undefined ? { ok: false, reason: 'not-found' } : { ok: true, text, bytes: text.length }
    },
    remove: async (name) => ({ ok: true, existed: files.delete(name) }),
    list: async () => ({ ok: true, files: [] }),
    usage: async () => ({ ok: true, usedBytes: 0, limitBytes: 20_000_000 }),
    ...over,
  }
}

describe('the kit file store behind the app interface', () => {
  it('is none where the host has no file system (the web viewer), so no download entry is shown', () => {
    expect(fileStoreOf(fakeFiles({ availability: { available: false, why: 'no-file-system' } }))).toBeNull()
  })

  it('writes, reads, finds and removes a file; a missing one reads as null', async () => {
    const store = fileStoreOf(fakeFiles())
    expect(store).not.toBeNull()
    if (store === null) return
    expect(await store.read('a.json')).toBeNull()
    await store.write('a.json', 'x')
    expect(await store.has('a.json')).toBe(true)
    expect(await store.read('a.json')).toBe('x')
    await store.remove('a.json')
    expect(await store.has('a.json')).toBe(false)
  })

  it('throws, naming the reason, when the host refuses a write', async () => {
    const store = fileStoreOf(fakeFiles({ write: async () => ({ ok: false, reason: 'quota-exceeded', bytes: 5, usedBytes: 20_000_000, limitBytes: 20_000_000 }) }))
    await expect(store?.write('a.json', 'x')).rejects.toThrow('quota-exceeded')
  })

  it('throws on a read that failed for any reason but a missing file', async () => {
    const store = fileStoreOf(fakeFiles({ read: async () => ({ ok: false, reason: 'io-error', message: 'boom' }) }))
    await expect(store?.read('a.json')).rejects.toThrow('io-error')
  })
})
