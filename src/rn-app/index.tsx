/**
 * Entry of the Language Practice rn-plugin. The viewer evaluates the built bundle, reads `hostApi`, refuses it
 * when it is newer than its own, and mounts the default export with `{ appId, initialPath }`. Everything the
 * bundle imports must be a host module (`RN_PLUGIN_HOST_MODULES` of `@dominevo/develop`) or plain JS the build
 * inlines.
 */
import { LanguageApp } from './LanguageApp.js'

/** The host API this bundle needs: `useKitFiles` is API 22, the kit pieces of a shell app (`Button`, `Row`, `ProgressRing`, `useKitNetwork`, the larger text sizes) API 21; `KitScreenScroll` is 13, `useKitStorage` 9. Equal to `PLUGIN_HOST_API` (a spec holds the two together). */
export const hostApi = 22
export default LanguageApp
