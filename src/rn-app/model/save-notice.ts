/**
 * Whether an answer is at risk: `phone` when the phone could not store it (a restart would lose what the hub
 * has not taken), `hub` when the phone has it and the hub does not yet. The worse of the two wins; null when all is stored.
 */
export type SaveNotice = 'phone' | 'hub'

export function saveNotice(state: { readonly saveFailed: boolean; readonly syncPending: boolean }): SaveNotice | null {
  if (state.saveFailed) return 'phone'
  return state.syncPending ? 'hub' : null
}

/**
 * Whether the hub is missing something the phone holds. A failed contact alone says nothing: a cold start with no network and
 * nothing queued has nothing to send. The queue (or a flag asking for a whole-document compare) is what decides.
 */
export function hubBehind(state: { readonly outbox: readonly unknown[]; readonly dirty?: boolean | undefined }): boolean {
  return state.outbox.length > 0 || state.dirty === true
}
