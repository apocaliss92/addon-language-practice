import { useAppSectionsHidden, useHostBack } from '@dominevo/viewer-kit'

/**
 * A full screen pushed over a section (an exercise player, a result page): while `active` the section selector
 * is hidden, and the shell's Back steps out through `back` instead of leaving the app.
 */
export function usePushedScreen(active: boolean, back: () => void): void {
  useAppSectionsHidden(active)
  useHostBack(() => {
    if (!active) return false
    back()
    return true
  })
}
