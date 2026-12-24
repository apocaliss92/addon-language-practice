import { useMemo } from 'react'
import { useKitLanguage } from '@dominevo/viewer-kit'
import { CATALOGS, translatorFor, type Translate } from './i18n/index.js'

/** The app's translator in the viewer's resolved language; re-renders when the language changes. */
export function useAppT(): Translate {
  const { resolved } = useKitLanguage()
  return useMemo(() => translatorFor(resolved), [resolved])
}

/** The language the app's own text is in: the viewer's when the app has a catalog for it, else English (as `translatorFor` reads). */
export function useAppLanguage(): string {
  const { resolved } = useKitLanguage()
  return CATALOGS.some((catalog) => catalog.locale === resolved) ? resolved : 'en'
}
