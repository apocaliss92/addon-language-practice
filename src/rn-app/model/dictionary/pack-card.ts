/**
 * What the Dictionary says about the download of the full dictionary, decided apart from how it is drawn.
 * The state is the hub's (`dictionary/pack`): the card only reads it, so a download started from one phone
 * is seen from another, and after the screen was left.
 */
import type { PackFailure, PackStatus } from '../../../shared/dictionary/download.js'
import type { Translate } from '../../i18n/index.js'

/** How often the hub is read again while it is looking or downloading. */
export const POLL_MS = 1000

export type PackCard =
  /** No pack answers and nothing is under way: the person can ask what a download would be. */
  | { readonly kind: 'ask' }
  /** The packs answer and this version of the addon has newer ones: the person can ask what a download would be. */
  | { readonly kind: 'update' }
  /** The packs answer and nothing is under way: shown where they are listed, with the way to remove them when the hub says this person may (`canRemove`: an administrator). */
  | { readonly kind: 'installed'; readonly canRemove: boolean }
  | { readonly kind: 'looking' }
  /** What would be downloaded; `size` null when the files are on the hub and only need installing. `update`: over packs that answer. */
  | { readonly kind: 'confirm'; readonly size: string | null; readonly update: boolean }
  | { readonly kind: 'running'; readonly received: string; readonly size: string; readonly percent: number }
  /** Trying again starts afresh, from what a download would be. */
  | { readonly kind: 'failed'; readonly reason: PackFailure }

/** Bytes as megabytes with one decimal, written as the language of the screen writes a number. */
export function megabytes(bytes: number, language: string): string {
  const text = (bytes / 1_000_000).toFixed(1)
  return `${language === 'it' ? text.replace('.', ',') : text} MB`
}

/** The card, or null when there is nothing to say: the packs answer and are the current ones, or the hub has not told its state. */
export function packCardOf(status: PackStatus | null, language: string): PackCard | null {
  if (status === null) return null
  const job = status.job
  switch (job.kind) {
    case 'idle':
      if (!status.installed) return { kind: 'ask' }
      return status.update ? { kind: 'update' } : null
    case 'looking':
      return { kind: 'looking' }
    case 'offered':
      return { kind: 'confirm', size: job.bytes === 0 ? null : megabytes(job.bytes, language), update: status.installed }
    case 'running':
      return { kind: 'running', received: megabytes(job.received, language), size: megabytes(job.bytes, language), percent: job.bytes === 0 ? 100 : Math.floor((job.received / job.bytes) * 100) }
    case 'failed':
      return { kind: 'failed', reason: job.reason }
  }
}

/** The card of packs that answer, for the page that lists them: null while the hub is busy with them or has none. */
export function installedCardOf(status: PackStatus | null): PackCard | null {
  return status !== null && status.installed && status.job.kind === 'idle' ? { kind: 'installed', canRemove: status.canRemove } : null
}

/** Whether the hub is at work, so its state is worth reading again. */
export function packPolls(status: PackStatus | null): boolean {
  return status?.job.kind === 'looking' || status?.job.kind === 'running'
}

export interface PackRemoveConfirm {
  readonly title: string
  readonly message: string
  readonly confirmLabel: string
  readonly cancelLabel: string
  readonly destructive: true
}

/** The question asked before the packs of a pair are deleted from the hub, both buttons in the language of the screen. */
export function packRemoveConfirmOf(t: Translate): PackRemoveConfirm {
  return { title: t('dict.pack.removeTitle'), message: t('dict.pack.removeBody'), confirmLabel: t('dict.pack.remove'), cancelLabel: t('dict.pack.cancel'), destructive: true }
}
