/**
 * One dictionary pack, open read-only. Every question is one prepared statement on an index: the file is
 * never read whole, and the memory the hub spends on it is SQLite's page cache, bounded below.
 */
import { createHash } from 'node:crypto'
import { createReadStream, statSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import { LanguageSchema, type Language } from '../../shared/content/common.js'
import { GENDERS, type Gender } from '../../shared/content/item.js'
import { DictPosSchema, FormsSchema, SenseSchema, type Forms, type Sense } from '../../shared/dictionary/schema.js'
import type { DictPos } from '../../shared/dictionary/ids.js'
import type { PackStamp } from '../../shared/dictionary/manifest.js'
import { PACK_FORMAT } from '../../shared/dictionary/sources.js'

/** SQLite's page cache per open pack, in KiB: what a pack may cost in memory whatever its size on disk. */
export const PACK_CACHE_KIB = 2048

export interface PackRow {
  readonly id: number
  readonly key: string
  readonly head: string
  readonly fold: string
  readonly pos: DictPos
  readonly genders: readonly Gender[]
  readonly forms: Forms
  readonly senses: readonly Sense[]
  readonly rank: number
}

/** A headword found through one of its inflected forms. */
export interface PackFormHit {
  readonly row: PackRow
  /** The key the form was found under. */
  readonly fold: string
  /** How the forms under that key are written, capitals included (`fahrt`, `fährt`; `Hunde`). */
  readonly spellings: readonly string[]
}

export interface PackHandle {
  readonly head: Language
  readonly target: Language
  readonly sourceDate: string
  /** Whether the pack indexes inflected forms: the source has them for some languages only. */
  readonly inflected: boolean
  /** The headwords that fold to one of the two keys, the most important first. */
  byFolds(folds: readonly [string, string], limit: number): readonly PackRow[]
  /** The headwords one of the two keys is an inflected form of. */
  byForms(folds: readonly [string, string], limit: number): readonly PackFormHit[]
  /**
   * The headwords that start with the key and are not the key itself, the most important first; after
   * them those that start with it only once their umlauts are spelled out (`maedch` for `Mädchen`).
   */
  byPrefix(fold: string, limit: number, offset: number): readonly PackRow[]
  byKey(key: string): PackRow | null
  /** The inflected forms of an entry, folded. */
  formFolds(id: number): readonly string[]
  /** How many statements ran since the pack was opened: what a spec counts. */
  statementsRun(): number
  close(): void
}

const isGender = (value: string): value is Gender => GENDERS.some((gender) => gender === value)

const RowSchema = z.object({
  id: z.number(),
  key: z.string(),
  head: z.string(),
  fold: z.string(),
  pos: DictPosSchema,
  genders: z.string().transform((text) => text.split(',').filter(isGender)),
  forms: z.string().transform((text): unknown => JSON.parse(text)).pipe(FormsSchema),
  senses: z.string().transform((text): unknown => JSON.parse(text)).pipe(z.array(SenseSchema)),
  rank: z.number(),
})

const MetaSchema = z.object({ format: z.literal(String(PACK_FORMAT)), head: LanguageSchema, target: LanguageSchema, sourceDate: z.string(), forms: z.string().regex(/^\d+$/) })
const FormSchema = z.object({ form_fold: z.string(), spelled: z.string().nullable() })

const COLUMNS = 'e.id, e.key, e.head, e.fold, e.pos, e.genders, e.forms, e.senses, e.rank'
/**
 * A start of one or two letters matches thousands of headwords, and the answer is their best few by
 * importance: a scan and a sort of all of them, which no index avoids. It is done once per start and page
 * and kept (the pack never changes while open); a longer start is a narrow index range and is asked each time.
 */
const SHORT_PREFIX = 2
const SHORT_PREFIX_KEPT = 256

/** Above every character a key can hold: the end of a prefix range. */
const LAST = '\u{10FFFF}'

export class PackUnreadable extends Error {}

/** Thrown by a pack that was open and can no longer be trusted (a row that does not read, a file changed on disk). The pack is closed by then: the caller asks again and is answered without it. */
export class PackDamaged extends Error {}

/** Opens a pack; throws `PackUnreadable` when the file is not one this version reads. */
export function openPack(path: string): PackHandle {
  let db: DatabaseSync
  try {
    db = new DatabaseSync(path, { readOnly: true })
  } catch (error) {
    throw new PackUnreadable(`cannot open ${path}: ${error instanceof Error ? error.message : String(error)}`)
  }
  try {
    db.exec(`PRAGMA cache_size = -${PACK_CACHE_KIB}`)
    const meta = MetaSchema.safeParse(Object.fromEntries(db.prepare('SELECT key, value FROM meta').all().map((row) => [String(row['key']), row['value']])))
    if (!meta.success) throw new PackUnreadable(`${path} is not a dictionary pack of format ${PACK_FORMAT}`)
    const folds = db.prepare(`SELECT ${COLUMNS} FROM entry e WHERE e.fold IN (?, ?) ORDER BY e.rank DESC, e.key LIMIT ?`)
    const forms = db.prepare(`SELECT ${COLUMNS}, f.fold AS form_fold, f.spelled FROM form f JOIN entry e ON e.id = f.entry WHERE f.fold IN (?, ?) ORDER BY e.rank DESC, e.key, f.fold LIMIT ?`)
    const prefix = db.prepare(
      `SELECT ${COLUMNS} FROM entry e WHERE (e.fold > ? AND e.fold < ?) OR (e.spelled > ? AND e.spelled < ?) ORDER BY (e.fold > ? AND e.fold < ?) DESC, e.rank DESC, e.fold, e.key LIMIT ? OFFSET ?`,
    )
    const key = db.prepare(`SELECT ${COLUMNS} FROM entry e WHERE e.key = ?`)
    const formsOf = db.prepare('SELECT fold FROM form WHERE entry = ? ORDER BY fold')
    let run = 0
    const short = new Map<string, readonly PackRow[]>()
    const rows = (raw: readonly unknown[]): PackRow[] => {
      run += 1
      return raw.map((row) => RowSchema.parse(row))
    }
    return {
      head: meta.data.head,
      target: meta.data.target,
      sourceDate: meta.data.sourceDate,
      inflected: Number(meta.data.forms) > 0,
      byFolds: ([a, b], limit) => rows(folds.all(a, b, limit)),
      byForms: ([a, b], limit) => {
        const raw = forms.all(a, b, limit)
        return rows(raw).map((row, index) => {
          const form = FormSchema.parse(raw[index])
          return { row, fold: form.form_fold, spellings: form.spelled === null ? [form.form_fold] : form.spelled.split(' ') }
        })
      },
      byPrefix: (fold, limit, offset) => {
        const ask = (): PackRow[] => rows(prefix.all(fold, fold + LAST, fold, fold + LAST, fold, fold + LAST, limit, offset))
        if ([...fold].length > SHORT_PREFIX) return ask()
        const name = `${fold}\n${limit}\n${offset}`
        const kept = short.get(name)
        if (kept !== undefined) return kept
        const found = ask()
        // The oldest goes first: a Map keeps the order its keys were added in.
        if (short.size >= SHORT_PREFIX_KEPT) for (const first of short.keys()) { short.delete(first); break }
        short.set(name, found)
        return found
      },
      byKey: (value) => rows(key.all(value))[0] ?? null,
      formFolds: (id) => {
        run += 1
        return formsOf.all(id).map((row) => String(row['fold']))
      },
      statementsRun: () => run,
      close: () => db.close(),
    }
  } catch (error) {
    db.close()
    throw error instanceof PackUnreadable ? error : new PackUnreadable(`${path} cannot be read as a dictionary pack: ${error instanceof Error ? error.message : String(error)}`)
  }
}

/**
 * Which of these stamps the file is, or null: its size, then its checksum, read once as a stream. A file
 * whose size is none of theirs is not read.
 */
export async function stampedAs(path: string, stamps: readonly PackStamp[]): Promise<PackStamp | null> {
  let size: number
  try {
    size = statSync(path).size
  } catch {
    return null
  }
  const sized = stamps.filter((stamp) => stamp.bytes === size)
  if (sized.length === 0) return null
  const hash = createHash('sha256')
  try {
    for await (const chunk of createReadStream(path)) hash.update(chunk)
  } catch {
    return null
  }
  const digest = hash.digest('hex')
  return sized.find((stamp) => stamp.sha256 === digest) ?? null
}

/** Whether the file is the one the stamp names. */
export async function packMatches(path: string, stamp: PackStamp): Promise<boolean> {
  return (await stampedAs(path, [stamp])) !== null
}
