/**
 * Entry of the Language Practice rn-plugin. The viewer evaluates the built bundle, reads `hostApi`, refuses it
 * when it is newer than its own, and mounts the default export with `{ appId, initialPath }`. Everything the
 * bundle imports must be a host module (`RN_PLUGIN_HOST_MODULES` of `@dominevo/develop`) or plain JS the build
 * inlines.
 */
import { LanguageApp } from './LanguageApp.js'

/** The host API this bundle needs: `KitScreenScroll` is API 13 (`AppSections` is 4, `useKitStorage` 9). */
export const hostApi = 13
export default LanguageApp
