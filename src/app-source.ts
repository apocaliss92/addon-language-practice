/**
 * The app in the viewer shell (`app-source`): an `rn-plugin` entry pointing at the bundles
 * `npm run build:app` writes to `dist/rn-app/`. The label is an i18n key with an English fallback.
 */
import type { AppDeclaration } from '@dominevo/types'
import { LANDING_KINDS } from './shared/landing.js'
import { PLUGIN_NATIVE_ASSET, PLUGIN_WEB_ASSET } from './plugin-version.js'

export const APP_ID = 'language-practice'
/** The host API the bundle is built against: the `hostApi` its `rn-app/index.tsx` exports (22: `useKitFiles`; 21: `Button`, `Row`, `ProgressRing`, `ProgressStrip`, `SaveDiscardBar`, `OptionRow`, `useKitNetwork` and the larger text sizes). */
export const PLUGIN_HOST_API = 22

/** `version` is the build's cache key (`readPluginVersion`); `null` (not built) declares no app. */
export function buildApp(version: string | null): readonly AppDeclaration[] {
  if (version === null) return []
  return [
    {
      id: APP_ID,
      label: { key: 'language-practice:apps.languagePractice', fallback: 'Language Practice' },
      icon: { kind: 'image', asset: 'assets/app-icon.svg' },
      entry: {
        kind: 'rn-plugin',
        native: PLUGIN_NATIVE_ASSET,
        web: PLUGIN_WEB_ASSET,
        hostApi: PLUGIN_HOST_API,
        version,
      },
      reach: { kind: 'hub' },
      adminOnly: false,
      // What a notification may open here (`src/rn-app/model/launch-target.ts` reads it).
      acceptsTargets: LANDING_KINDS,
      nav: [],
      takesSharedSearch: false,
      settings: null,
    },
  ]
}
