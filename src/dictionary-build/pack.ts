/**
 * Writes one pack: a SQLite file the hub opens read-only and queries by index, so it never holds the
 * dictionary in memory.
 *
 *   entry(id, key, head, fold, spelled, pos, genders, forms, senses, rank)   one row per headword and part of speech
 *   entry_fold(fold, rank DESC)                                     exact, accent-forgiving and prefix search
 *   entry_spelled(spelled)                                          a headword by its start with the umlauts spelled out (`maedch`)
 *   form(fold, entry, spelled)                                      an inflected form to its headwords; `spelled` when the forms
 *                                                                   under the key are not all written like it (`fahrt fährt`)
 *   form_entry(entry)                                               the forms of one headword, for its page
 *   meta(key, value)                                                format, languages, source date, credit, licence, counts
 *
 * The same entries give the same bytes (rows go in sorted, nothing reads the clock), so the checksum in the
 * manifest is the checksum of any rebuild from the same source files.
 */
import { createHash } from 'node:crypto'
import { readFileSync, rmSync, statSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import type { Language } from '../shared/content/common.js'
import { PACK_FORMAT, WIKDICT_SOURCE, packLicenceText } from '../shared/dictionary/sources.js'
import { packFile, type PackStamp } from '../shared/dictionary/manifest.js'
import type { PackEntry } from './wikdict.js'

export interface PackInfo {
  readonly head: Language
  readonly target: Language
  /** The date of the source files, `YYYY-MM-DD`. */
  readonly sourceDate: string
}

const SCHEMA = `
  PRAGMA page_size = 4096;
  PRAGMA journal_mode = OFF;
  PRAGMA synchronous = OFF;
  CREATE TABLE meta(key TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID;
  CREATE TABLE entry(id INTEGER PRIMARY KEY, key TEXT NOT NULL UNIQUE, head TEXT NOT NULL, fold TEXT NOT NULL, spelled TEXT, pos TEXT NOT NULL, genders TEXT NOT NULL, forms TEXT NOT NULL, senses TEXT NOT NULL, rank REAL NOT NULL);
  CREATE TABLE form(fold TEXT NOT NULL, entry INTEGER NOT NULL, spelled TEXT, PRIMARY KEY(fold, entry)) WITHOUT ROWID;
`

export function writePack(path: string, entries: readonly PackEntry[], info: PackInfo): PackStamp {
  rmSync(path, { force: true })
  const db = new DatabaseSync(path)
  let forms = 0
  try {
    db.exec(SCHEMA)
    db.exec('BEGIN')
    const entry = db.prepare('INSERT INTO entry(id, key, head, fold, spelled, pos, genders, forms, senses, rank) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    const form = db.prepare('INSERT OR IGNORE INTO form(fold, entry, spelled) VALUES (?, ?, ?)')
    entries.forEach((item, index) => {
      const id = index + 1
      entry.run(id, item.key, item.head, item.fold, item.spelled, item.pos, item.genders.join(','), JSON.stringify(item.forms), JSON.stringify(item.senses), item.rank)
      for (const fold of item.formFolds) {
        form.run(fold, id, item.formSpelled[fold] ?? null)
        forms += 1
      }
    })
    const meta = db.prepare('INSERT INTO meta(key, value) VALUES (?, ?)')
    const name = `${info.head}-${info.target}`
    const values: readonly (readonly [string, string])[] = [
      ['credit', WIKDICT_SOURCE.credit],
      ['entries', String(entries.length)],
      ['format', String(PACK_FORMAT)],
      ['forms', String(forms)],
      ['head', info.head],
      ['licence', packLicenceText(name, info.sourceDate)],
      ['source', WIKDICT_SOURCE.id],
      ['sourceDate', info.sourceDate],
      ['target', info.target],
    ]
    for (const [key, value] of values) meta.run(key, value)
    db.exec('COMMIT')
    db.exec('CREATE INDEX entry_fold ON entry(fold, rank DESC)')
    db.exec('CREATE INDEX entry_spelled ON entry(spelled) WHERE spelled IS NOT NULL')
    db.exec('CREATE INDEX form_entry ON form(entry)')
    db.exec('VACUUM')
  } finally {
    db.close()
  }
  return { file: packFile(info.head, info.target), head: info.head, target: info.target, bytes: statSync(path).size, sha256: createHash('sha256').update(readFileSync(path)).digest('hex'), entries: entries.length, forms }
}
