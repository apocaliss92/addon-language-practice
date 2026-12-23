import type { StoreDoor } from '../progress-store.js'

type Row = Record<string, unknown>

/**
 * What the real engine answers for a TEXT column whose text is a JSON object or array: the parsed value, not the
 * text that was written. A door that returned the text would hide every reader that insists on a string.
 */
function engineRead(row: Row): Row {
  const out: Row = {}
  for (const [key, value] of Object.entries(row)) out[key] = typeof value === 'string' ? parsedIfStructured(value) : value
  return out
}

function parsedIfStructured(text: string): unknown {
  if (!/^\s*[[{]/.test(text)) return text
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

/** An in-memory door that honours the composite key like the real store: an upsert on the conflict columns replaces the row. */
export function memoryDoor(): StoreDoor & { readonly rows: Row[]; readonly declared: string[] } {
  const rows: Row[] = []
  const declared: string[] = []
  // A row belongs to the collection it was written to; a row pushed by hand is a progress row.
  const owner = new WeakMap<Row, string>()
  const own = (row: Row): string => owner.get(row) ?? 'language-practice:progress'
  return {
    rows,
    declared,
    declare: async (declaration) => {
      declared.push(declaration.collection)
    },
    query: async (collection, where, page) => {
      const found = rows.filter((row) => own(row) === collection && Object.entries(where ?? {}).every(([key, value]) => row[key] === value))
      const window = page === undefined ? found : found.slice(page.offset, page.offset + page.limit)
      return window.map((row) => engineRead(row))
    },
    upsert: async (collection, conflict, batch) => {
      for (const incoming of batch) {
        const at = rows.findIndex((row) => own(row) === collection && conflict.every((key) => row[key] === incoming[key]))
        const next = { ...incoming }
        owner.set(next, collection)
        if (at === -1) rows.push(next)
        else rows[at] = next
      }
    },
    deleteWhere: async (collection, where) => {
      let removed = 0
      for (let i = rows.length - 1; i >= 0; i--) {
        const row = rows[i]
        if (row !== undefined && own(row) === collection && Object.entries(where).every(([key, value]) => row[key] === value)) {
          rows.splice(i, 1)
          removed++
        }
      }
      return removed
    },
  }
}

