/**
 * The kit pieces of host API 21 and 22 (`docs/plugin-host-api.md` of the viewer) that the published
 * `@dominevo/viewer-kit` types do not declare yet. This file is the review point for "does the host
 * really export it": remove each declaration the day the package declares it. The theme additions
 * (`typography.size.xl`..`xxxl`, `colors.categoryA`..`categoryC`) cannot be merged into the interface,
 * so `theme.ts` reads them through a type guard.
 */
import type { ReactElement, ReactNode } from 'react'

declare module '@dominevo/viewer-kit' {
  export type KitProgress = { readonly kind: 'known'; readonly fraction: number } | { readonly kind: 'unknown' }

  export interface KitButtonProps {
    readonly label: string
    readonly onPress: () => void
    readonly kind?: 'primary' | 'secondary' | 'danger'
    readonly size?: 'md' | 'lg'
    readonly disabled?: boolean
    /** In flight: a spinner beside the label, and no second press. */
    readonly busy?: boolean
    /** Share a row equally with its siblings. */
    readonly grow?: boolean
    readonly testID?: string
  }
  export function Button(props: KitButtonProps): ReactElement

  export interface KitProgressStripProps {
    readonly progress: KitProgress
    readonly width: number
    readonly color: string
    readonly trackColor: string
    readonly height: number
  }
  export function ProgressStrip(props: KitProgressStripProps): ReactElement

  export interface KitProgressRingProps {
    /** `0..1`, or `null` when how far is not known. */
    readonly value: number | null
    readonly size?: number
    readonly strokeWidth?: number
    readonly children?: ReactNode
    readonly label?: string
    readonly testID?: string
  }
  export function ProgressRing(props: KitProgressRingProps): ReactElement

  export interface KitRowProps {
    readonly label: string
    readonly description?: string
    readonly value?: string
    /** A catalog icon name. */
    readonly icon?: string
    readonly onPress?: () => void
    readonly danger?: boolean
    readonly right?: ReactNode
    readonly last?: boolean
    readonly leading?: ReactNode
    readonly selected?: boolean
    readonly disabled?: boolean
    /** The row runs an action: pressable, no trailing chevron. */
    readonly action?: boolean
    readonly footnote?: string
    readonly testID?: string
  }
  export function Row(props: KitRowProps): ReactElement

  export interface KitSaveDiscardBarProps {
    readonly onSave: () => void
    readonly onDiscard: () => void
    readonly message?: string
    readonly dirty?: boolean
    readonly saving?: boolean
    readonly saveDisabled?: boolean
    readonly testID?: string
  }
  export function SaveDiscardBar(props: KitSaveDiscardBarProps): ReactElement

  export interface KitOptionRowProps {
    readonly label: string
    readonly state: 'idle' | 'chosen' | 'right' | 'wrong'
    readonly onPress: () => void
    readonly disabled?: boolean
    readonly testID?: string
  }
  export function OptionRow(props: KitOptionRowProps): ReactElement

  export type KitNetwork = { readonly kind: 'wifi' | 'cellular' | 'ethernet' | 'other' | 'offline' }
  /** The link this device is on; `null` until the platform answers. */
  export function useKitNetwork(): KitNetwork | null

  export type KitFileFailure =
    | { readonly ok: false; readonly reason: 'unavailable'; readonly why: KitFilesWhy }
    | { readonly ok: false; readonly reason: 'invalid-name'; readonly why: 'empty' | 'too-long' | 'separator' | 'control-character' | 'reserved-prefix' | 'not-text' }
    | { readonly ok: false; readonly reason: 'invalid-text' }
    | { readonly ok: false; readonly reason: 'too-many-files'; readonly count: number; readonly limit: number }
    | { readonly ok: false; readonly reason: 'too-large'; readonly bytes: number; readonly limitBytes: number }
    | { readonly ok: false; readonly reason: 'quota-exceeded'; readonly bytes: number; readonly usedBytes: number; readonly limitBytes: number }
    | { readonly ok: false; readonly reason: 'disk-full' }
    | { readonly ok: false; readonly reason: 'io-error'; readonly message: string }
  export type KitFilesWhy = 'no-scope' | 'no-file-system' | 'invalid-namespace'
  export interface KitFiles {
    readonly availability: { readonly available: true; readonly maxFileBytes: number; readonly maxTotalBytes: number } | { readonly available: false; readonly why: KitFilesWhy }
    write(name: string, text: string): Promise<{ readonly ok: true; readonly bytes: number } | KitFileFailure>
    read(name: string): Promise<{ readonly ok: true; readonly text: string; readonly bytes: number } | { readonly ok: false; readonly reason: 'not-found' } | KitFileFailure>
    remove(name: string): Promise<{ readonly ok: true; readonly existed: boolean } | KitFileFailure>
    list(): Promise<{ readonly ok: true; readonly files: readonly { readonly name: string; readonly bytes: number }[] } | KitFileFailure>
    usage(): Promise<{ readonly ok: true; readonly usedBytes: number; readonly limitBytes: number } | KitFileFailure>
  }
  export function useKitFiles(namespace: string): KitFiles
}
