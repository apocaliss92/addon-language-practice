/** What the validator reports. An error stops the build; a warning is printed and does not. */
export interface Finding {
  readonly severity: 'error' | 'warning'
  /** A stable name for the check, what a spec and a person can search for. */
  readonly code: string
  readonly file: string
  readonly message: string
  /** The ids involved, both of them for a duplicate. */
  readonly ids: readonly string[]
}

export const error = (code: string, file: string, message: string, ids: readonly string[] = []): Finding => ({ severity: 'error', code, file, message, ids })
export const warning = (code: string, file: string, message: string, ids: readonly string[] = []): Finding => ({ severity: 'warning', code, file, message, ids })

export const hasErrors = (findings: readonly Finding[]): boolean => findings.some((f) => f.severity === 'error')

export function describeFinding(f: Finding): string {
  const ids = f.ids.length === 0 ? '' : ` [${f.ids.join(', ')}]`
  return `${f.severity === 'error' ? 'ERROR' : 'warn '} ${f.code}  ${f.file}: ${f.message}${ids}`
}
