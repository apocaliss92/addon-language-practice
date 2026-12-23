/** Two small packs built by the real builder from fixture WikDict rows, and the sample course as the hub serves it. */
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { buildContent } from '../../../content-build/build.js'
import { writePack } from '../../../dictionary-build/pack.js'
import { readWikdict } from '../../../dictionary-build/wikdict.js'
import { bilingual, GERMAN_ENTRIES, GERMAN_FORMS, GERMAN_GENDERS, GERMAN_ITALIAN, GERMAN_ODD, ITALIAN_KNOWN, mono, ODD_ENTRIES, ODD_FORMS, ODD_GENDERS, type TranslationRow } from '../../../dictionary-build/__tests__/wikdict-fixture.js'
import { sampleTree } from '../../../shared/content/__tests__/sample.js'
import { MANIFEST_FILE, type PackManifest, type PackStamp } from '../../../shared/dictionary/manifest.js'
import { PACK_FORMAT } from '../../../shared/dictionary/sources.js'
import type { ContentSource } from '../../routes.js'

export const NOW = new Date('2026-12-23T00:00:00.000Z')

const EXTRA_GERMAN: readonly TranslationRow[] = [['deu/kalt__Adjektiv__1', '01', 'eine niedrige Temperatur habend', 'kalt', 'freddo | gelato', 203.6, 1.65]]

const ITALIAN_GERMAN: readonly TranslationRow[] = [
  ['ita/cane__sost__1', null, 'animale domestico', 'cane', 'Hund', 212, 1.5],
  ['ita/caldo__agg__1', null, 'che ha una temperatura alta', 'caldo', 'warm | heiß', 180, 1.04],
  ['ita/città__sost__1', null, 'centro abitato', 'città', 'Stadt', 190, 2.1],
]

export function packDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'dict-packs-'))
  const german = readWikdict({
    bilingual: bilingual([...GERMAN_ITALIAN, ...GERMAN_ODD, ...EXTRA_GERMAN]),
    mono: mono([...GERMAN_ENTRIES, ...ODD_ENTRIES, ['deu/kalt__Adjektiv__1', 'kalt', 'adjective']], [...GERMAN_GENDERS, ...ODD_GENDERS], [...GERMAN_FORMS, ...ODD_FORMS]),
    targetMono: mono(ITALIAN_KNOWN, [], []),
    head: 'de',
    target: 'it',
  })
  writePack(join(dir, 'de-it.sqlite'), german.entries, { head: 'de', target: 'it', sourceDate: '2026-11-25' })
  const italian = readWikdict({ bilingual: bilingual(ITALIAN_GERMAN), mono: null, head: 'it', target: 'de' })
  writePack(join(dir, 'it-de.sqlite'), italian.entries, { head: 'it', target: 'de', sourceDate: '2026-11-25' })
  return dir
}

export function sampleContent(): ContentSource {
  const built = buildContent(sampleTree(), NOW)
  if (built.failed) throw new Error('the sample content does not build')
  const files = new Map(built.files.map((file) => [file.path, Buffer.from(file.content, 'utf8')]))
  return { read: (path) => files.get(path) ?? null }
}

/** The stamp of a pack file as it is on disk now. */
export function stampOf(path: string, stamp: PackStamp): PackStamp {
  return { ...stamp, bytes: statSync(path).size, sha256: createHash('sha256').update(readFileSync(path)).digest('hex') }
}

/**
 * An installed folder (packs and manifest) whose German pack is a well-formed SQLite file with one row no
 * version of the hub can read (`Fahrt` has a part of speech that does not exist), stamped as it is: the
 * boot check passes, the row fails when a search reaches it.
 */
export function installedWithBadRow(): string {
  const dir = mkdtempSync(join(tmpdir(), 'dict-bad-row-'))
  const german = readWikdict({ bilingual: bilingual(GERMAN_ITALIAN), mono: mono(GERMAN_ENTRIES, GERMAN_GENDERS, GERMAN_FORMS), head: 'de', target: 'it' })
  const path = join(dir, 'de-it.sqlite')
  const written = writePack(path, german.entries, { head: 'de', target: 'it', sourceDate: '2026-11-25' })
  const db = new DatabaseSync(path)
  db.prepare("UPDATE entry SET pos = 'no-such-part' WHERE head = ?").run('Fahrt')
  db.close()
  const manifest: PackManifest = { format: PACK_FORMAT, source: 'wikdict', sourceDate: '2026-11-25', licence: 'CC BY-SA 4.0', packs: [stampOf(path, written)] }
  writeFileSync(join(dir, MANIFEST_FILE), JSON.stringify(manifest))
  return dir
}
