import { useKitTheme, type KitTheme } from '@dominevo/viewer-kit'

/** The kit theme as the app reads it. The kit types carry the larger text sizes and the three generic category colours, which the host provides from API 21 (this bundle needs 22). */
export type AppTheme = KitTheme

export function useTheme(): AppTheme {
  return useKitTheme()
}
