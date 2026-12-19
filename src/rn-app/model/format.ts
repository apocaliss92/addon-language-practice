/** A byte count the way the Downloads screen shows it: `3.5 KB`, `1.2 MB`. */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/** The per cent shown for a 0..1 score. */
export const percent = (fraction: number): string => `${Math.round(fraction * 100)}%`
