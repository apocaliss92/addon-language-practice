import { useKitTheme, type KitTheme } from '@dominevo/viewer-kit'

/** What host API 21 adds to the theme: three larger text sizes and three generic category colours (the meaning is the app's own, always paired with a word or a shape). */
export interface Api21Theme {
  readonly typography: { readonly size: { readonly xl: number; readonly xxl: number; readonly xxxl: number } }
  readonly colors: { readonly categoryA: string; readonly categoryB: string; readonly categoryC: string }
}
export type AppTheme = KitTheme & Api21Theme

const hasApi21 = (theme: KitTheme): theme is AppTheme => 'xxxl' in theme.typography.size && 'categoryA' in theme.colors

/**
 * The kit theme with the host API 21 additions. A viewer that does not have them cannot load this app (its
 * host API is 22), so the fallback below is only a safety net: the sizes the kit documents and the nearest
 * existing colours.
 */
export function useTheme(): AppTheme {
  const theme = useKitTheme()
  if (hasApi21(theme)) return theme
  return {
    ...theme,
    typography: { ...theme.typography, size: { ...theme.typography.size, xl: 20, xxl: 26, xxxl: 30 } },
    colors: { ...theme.colors, categoryA: theme.colors.info, categoryB: theme.colors.warning, categoryC: theme.colors.foregroundMuted },
  }
}
