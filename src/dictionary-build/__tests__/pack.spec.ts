import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { describe, expect, it } from 'vitest'
import { writePack } from '../pack.js'
import { readWikdict } from '../wikdict.js'
import { bilingual, GERMAN_ENTRIES, GERMAN_FORMS, GERMAN_GENDERS, GERMAN_ITALIAN, mono } from './wikdict-fixture.js'

const INFO = { head: 'de', target: 'it', sourceDate: '2026-11-25' } as const
const entries = (): ReturnType<typeof readWikdict>['entries'] => readWikdict({ bilingual: bilingual(GERMAN_ITALIAN), mono: mono(GERMAN_ENTRIES, GERMAN_GENDERS, GERMAN_FORMS), head: 'de', target: 'it' }).entries

describe('writing a pack', () => {
  it('the same entries give the same bytes, and the stamp is the checksum of the file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pack-'))
    const first = writePack(join(dir, 'a.sqlite'), entries(), INFO)
    const second = writePack(join(dir, 'b.sqlite'), entries(), INFO)
    expect(second.sha256).toBe(first.sha256)
    expect(readFileSync(join(dir, 'a.sqlite')).equals(readFileSync(join(dir, 'b.sqlite')))).toBe(true)
    expect(first).toMatchObject({ file: 'de-it.sqlite', head: 'de', target: 'it', entries: entries().length })
    expect(first.bytes).toBe(readFileSync(join(dir, 'a.sqlite')).length)
  })

  it('carries the credit, the licence and the date of the source inside the file', () => {
    const path = join(mkdtempSync(join(tmpdir(), 'pack-')), 'de-it.sqlite')
    writePack(path, entries(), INFO)
    const db = new DatabaseSync(path, { readOnly: true })
    const meta = Object.fromEntries(db.prepare('SELECT key, value FROM meta').all().map((row) => [String(row['key']), String(row['value'])]))
    db.close()
    expect(meta['sourceDate']).toBe('2026-11-25')
    expect(meta['credit']).toContain('WikDict')
    expect(meta['licence']).toContain('https://creativecommons.org/licenses/by-sa/4.0/')
    expect(meta['licence']).toContain('files of 2026-11-25')
  })

  it('searches by the index, not by reading the table', () => {
    const path = join(mkdtempSync(join(tmpdir(), 'pack-')), 'de-it.sqlite')
    writePack(path, entries(), INFO)
    const db = new DatabaseSync(path, { readOnly: true })
    const plan = (sql: string): string => db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all().map((row) => String(row['detail'])).join(' | ')
    expect(plan("SELECT * FROM entry WHERE fold IN ('a', 'b')")).toMatch(/USING INDEX entry_fold/)
    expect(plan("SELECT * FROM entry WHERE fold >= 'a' AND fold < 'b' ORDER BY rank DESC")).toMatch(/USING INDEX entry_fold/)
    expect(plan("SELECT e.* FROM form f JOIN entry e ON e.id = f.entry WHERE f.fold IN ('a', 'b')")).toMatch(/SEARCH f USING PRIMARY KEY/)
    expect(plan('SELECT fold FROM form WHERE entry = 1 ORDER BY fold')).toMatch(/USING (COVERING )?INDEX form_entry/)
    // The words that start with a query, as written or once an umlaut is spelled out: two index ranges, never the table.
    const starts = plan("SELECT * FROM entry e WHERE (e.fold > 'a' AND e.fold < 'b') OR (e.spelled > 'a' AND e.spelled < 'b') ORDER BY (e.fold > 'a' AND e.fold < 'b') DESC, e.rank DESC")
    expect(starts).toMatch(/INDEX entry_fold/)
    expect(starts).toMatch(/INDEX entry_spelled/)
    expect(starts).not.toMatch(/SCAN e\b/)
    db.close()
  })
})
