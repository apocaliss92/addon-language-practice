/**
 * The kit pieces this app needs that the kit types declare as possibly absent (everything added after the
 * base API). The bundle declares host API 22 (`index.tsx`), and a viewer older than that refuses to load it,
 * so on any host that runs the app these exports exist. They are checked here, once, when the bundle loads:
 * a host that lacks one fails with a message that names it, instead of a blank screen at the first render.
 * Import these from this module, never from `@dominevo/viewer-kit` directly.
 */
import {
  Button as kitButton,
  OptionRow as kitOptionRow,
  ProgressRing as kitProgressRing,
  Row as kitRow,
  SaveDiscardBar as kitSaveDiscardBar,
  useKitFiles as kitUseKitFiles,
  useKitNetwork as kitUseKitNetwork,
} from '@dominevo/viewer-kit'

/** The export, or an error naming it when the host does not provide it. */
export function requireKitExport<T>(value: T | undefined, name: string): T {
  if (value === undefined) throw new Error(`Language Practice needs the host's "${name}" (host API 22), and this viewer does not provide it. Update the viewer app.`)
  return value
}

export const Button = requireKitExport(kitButton, 'Button')
export const OptionRow = requireKitExport(kitOptionRow, 'OptionRow')
export const ProgressRing = requireKitExport(kitProgressRing, 'ProgressRing')
export const Row = requireKitExport(kitRow, 'Row')
export const SaveDiscardBar = requireKitExport(kitSaveDiscardBar, 'SaveDiscardBar')
export const useKitFiles = requireKitExport(kitUseKitFiles, 'useKitFiles')
export const useKitNetwork = requireKitExport(kitUseKitNetwork, 'useKitNetwork')
