/** The device key-value store, as far as the legacy-key migration needs it. */
export interface KeyStore {
  readonly setItem: (key: string, value: string) => Promise<void>
  readonly removeItem: (key: string) => Promise<void>
}

/**
 * Writes the new state and, only once that write has succeeded, removes the keys it replaces. A failed
 * write keeps them (they are the only copy) and is reported through `report`. Resolves true when saved.
 */
export async function saveThenDropLegacy(store: KeyStore, key: string, value: string, legacyKeys: readonly string[], report: (message: string) => void): Promise<boolean> {
  try {
    await store.setItem(key, value)
  } catch (error: unknown) {
    report(`could not save ${key}; the old keys stay: ${error instanceof Error ? error.message : String(error)}`)
    return false
  }
  for (const legacy of legacyKeys) {
    try {
      await store.removeItem(legacy)
    } catch (error: unknown) {
      report(`could not remove ${legacy}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  return true
}
