import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { saveThenDropLegacy, type KeyStore } from '../legacy-keys.js'

function store(failWrite: boolean): { readonly store: KeyStore; readonly removed: string[]; readonly logs: string[] } {
  const removed: string[] = []
  const logs: string[] = []
  return {
    removed,
    logs,
    store: {
      setItem: async () => {
        if (failWrite) throw new Error('disk full')
      },
      removeItem: async (key) => {
        removed.push(key)
      },
    },
  }
}

describe('saveThenDropLegacy', () => {
  it('removes the old keys only after the new state is written', async () => {
    const s = store(false)
    const saved = await saveThenDropLegacy(s.store, 'state:en-it', '{}', ['progress:en-it', 'outbox:en-it'], (m) => s.logs.push(m))
    expect(saved).toBe(true)
    expect(s.removed).toEqual(['progress:en-it', 'outbox:en-it'])
    expect(s.logs).toEqual([])
  })

  it('keeps the old keys and says so when the write fails', async () => {
    const s = store(true)
    const saved = await saveThenDropLegacy(s.store, 'state:en-it', '{}', ['progress:en-it', 'outbox:en-it'], (m) => s.logs.push(m))
    expect(saved).toBe(false)
    expect(s.removed).toEqual([])
    expect(s.logs).toHaveLength(1)
    expect(s.logs[0]).toContain('disk full')
  })

  it('practice.tsx drops the legacy keys through it and never with a bare removeItem', () => {
    const source = readFileSync(new URL('../../practice.tsx', import.meta.url), 'utf8')
    expect(source).toContain('saveThenDropLegacy(')
    expect(source).not.toMatch(/removeItem\(keyLegacy/)
  })
})
