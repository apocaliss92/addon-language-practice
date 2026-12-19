/**
 * The app's own string lookup, pure. A key resolves in the active catalog, then in English, then to the
 * key itself (a missing string is visible, never blank); `{{name}}` slots are filled from the variables.
 * The viewer's `useT` is for the viewer's own catalog: an addon app ships its text with the bundle.
 */
export interface AppCatalog {
  readonly locale: string
  readonly strings: Readonly<Record<string, string>>
}
export type TranslateVars = Readonly<Record<string, string | number>>
export type Translate = (key: string, vars?: TranslateVars) => string

function interpolate(text: string, vars: TranslateVars | undefined): string {
  if (vars === undefined) return text
  return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (slot: string, name: string) => {
    const value = vars[name]
    return value === undefined ? slot : String(value)
  })
}

export function createTranslate(active: AppCatalog, fallback: AppCatalog): Translate {
  return (key, vars) => {
    const text = active.strings[key] ?? fallback.strings[key]
    return text === undefined ? key : interpolate(text, vars)
  }
}
