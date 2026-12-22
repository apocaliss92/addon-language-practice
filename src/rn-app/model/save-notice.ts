/**
 * Whether an answer is at risk: `phone` when the phone could not store it (a restart would lose what the hub
 * has not taken), `hub` when the phone has it and the hub does not yet. The worse of the two wins; null when all is stored.
 */
export type SaveNotice = 'phone' | 'hub'

export function saveNotice(state: { readonly saveFailed: boolean; readonly syncPending: boolean }): SaveNotice | null {
  if (state.saveFailed) return 'phone'
  return state.syncPending ? 'hub' : null
}
