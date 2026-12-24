import { useKitTheme, type KitTheme } from '@dominevo/viewer-kit'

/** The kit theme as the app reads it. The kit types carry the larger text sizes and the three generic category colours, which the host provides from API 21 (this bundle needs 22). */
export type AppTheme = KitTheme

export function useTheme(): AppTheme {
  return useKitTheme()
}

export interface LargeText {
  readonly xl: number
  readonly xxl: number
  readonly xxxl: number
}

/**
 * The larger text sizes (host API 21), read through a widened record: a kit typing that predates them still
 * compiles, and a size the host does not have falls back on the largest one below it.
 */
export function largeText(typography: AppTheme['typography']): LargeText {
  const size: Readonly<Record<string, number>> = typography.size
  const xl = size['xl'] ?? typography.size.lg
  const xxl = size['xxl'] ?? xl
  return { xl, xxl, xxxl: size['xxxl'] ?? xxl }
}
