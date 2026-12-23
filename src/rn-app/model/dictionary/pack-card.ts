/**
 * What the Dictionary says about the download of the full dictionary, decided apart from how it is drawn.
 * The state is the hub's (`dictionary/pack`): the card only reads it, so a download started from one phone
 * is seen from another, and after the screen was left.
 */
import type { PackFailure, PackStatus } from '../../../shared/dictionary/download.js'

/** How often the hub is read again while it is looking or downloading. */
export const POLL_MS = 1000

export type PackCard =
  /** No pack answers and nothing is under way: the person can ask what a download would be. */
  | { readonly kind: 'ask' }
  | { readonly kind: 'looking' }
  /** What would be downloaded; `size` null when the files are on the hub and only need installing. */
  | { readonly kind: 'confirm'; readonly size: string | null }
  | { readonly kind: 'running'; readonly received: string; readonly size: string; readonly percent: number }
  | { readonly kind: 'failed'; readonly reason: PackFailure; readonly retry: 'offer' | 'download' }

/** Bytes as megabytes with one decimal, written as the language of the screen writes a number. */
export function megabytes(bytes: number, language: string): string {
  const text = (bytes / 1_000_000).toFixed(1)
  return `${language === 'it' ? text.replace('.', ',') : text} MB`
}

/** The card, or null when there is nothing to say: the packs answer, or the hub has not told its state. */
export function packCardOf(status: PackStatus | null, language: string): PackCard | null {
  if (status === null) return null
  const job = status.job
  switch (job.kind) {
    case 'idle':
      return status.installed ? null : { kind: 'ask' }
    case 'looking':
      return { kind: 'looking' }
    case 'offered':
      return { kind: 'confirm', size: job.bytes === 0 ? null : megabytes(job.bytes, language) }
    case 'running':
      return { kind: 'running', received: megabytes(job.received, language), size: megabytes(job.bytes, language), percent: job.bytes === 0 ? 100 : Math.floor((job.received / job.bytes) * 100) }
    case 'failed':
      return { kind: 'failed', reason: job.reason, retry: job.step }
  }
}

/** Whether the hub is at work, so its state is worth reading again. */
export function packPolls(status: PackStatus | null): boolean {
  return status?.job.kind === 'looking' || status?.job.kind === 'running'
}
