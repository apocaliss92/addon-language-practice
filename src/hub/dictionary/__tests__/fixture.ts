/** Two small packs built by the real builder from fixture WikDict rows, and the sample course as the hub serves it. */
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import { buildContent } from '../../../content-build/build.js'
import { writePack } from '../../../dictionary-build/pack.js'
import { readWikdict } from '../../../dictionary-build/wikdict.js'
import { bilingual, GERMAN_ENTRIES, GERMAN_FORMS, GERMAN_GENDERS, GERMAN_ITALIAN, GERMAN_ODD, GERMAN_ORDER, ITALIAN_KNOWN, mono, ODD_ENTRIES, ODD_FORMS, ODD_GENDERS, ORDER_ENTRIES, ORDER_FORMS, type TranslationRow } from '../../../dictionary-build/__tests__/wikdict-fixture.js'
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
    bilingual: bilingual([...GERMAN_ITALIAN, ...GERMAN_ODD, ...GERMAN_ORDER, ...EXTRA_GERMAN]),
    mono: mono([...GERMAN_ENTRIES, ...ODD_ENTRIES, ...ORDER_ENTRIES, ['deu/kalt__Adjektiv__1', 'kalt', 'adjective']], [...GERMAN_GENDERS, ...ODD_GENDERS], [...GERMAN_FORMS, ...ODD_FORMS, ...ORDER_FORMS]),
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

const example = { text: 'Das ist ein Beispiel.', translation: 'Questo è un esempio.' }
const ORDER_ITEMS: readonly unknown[] = [
  { kind: 'word', pos: 'noun', id: 'fahrt', term: 'Fahrt', meaning: 'viaggio, tragitto', level: 'A1', gender: 'feminine', plural: 'Fahrten', examples: [example] },
  { kind: 'word', pos: 'verb', id: 'fahren', term: 'fahren', meaning: 'andare con un mezzo', level: 'A1', separable: false, participle: 'gefahren', preterite: 'fuhr', present: { du: 'fährst', er: 'fährt' }, examples: [example] },
  { kind: 'word', pos: 'noun', id: 'haus', term: 'Haus', meaning: 'casa', level: 'A1', gender: 'neuter', plural: 'Häuser', examples: [example] },
  { kind: 'word', pos: 'noun', id: 'apfel', term: 'Apfel', meaning: 'mela', level: 'A1', gender: 'masculine', plural: 'Äpfel', examples: [example] },
  { kind: 'word', pos: 'noun', id: 'strasse', term: 'Straße', meaning: 'strada', level: 'A1', gender: 'feminine', plural: 'Straßen', examples: [example] },
  { kind: 'word', pos: 'noun', id: 'wurst', term: 'Wurst', meaning: 'würstel', level: 'A1', gender: 'feminine', plural: 'Würste', examples: [example] },
  { kind: 'word', pos: 'noun', id: 'maedchen', term: 'Mädchen', meaning: 'ragazza', level: 'A1', gender: 'neuter', plural: 'Mädchen', examples: [example] },
]

/**
 * The sample course with a few more of our own words in its unit, as the hub would serve them: the words
 * the order of a search is judged on (`Fahrt` and `fahren`, `Haus`, `Apfel`, `Straße`, `Mädchen`), with
 * the forms our content carries for them.
 */
export function orderContent(): ContentSource {
  const base = sampleContent()
  const unit = 'it-de/a1/tiere.json'
  const UnitShape = z.looseObject({ lessons: z.array(z.looseObject({ items: z.array(z.unknown()) })) })
  const parsed = UnitShape.parse(JSON.parse(base.read(unit)?.toString('utf8') ?? 'null'))
  const patched = { ...parsed, lessons: parsed.lessons.map((lesson, index) => (index === 0 ? { ...lesson, items: [...lesson.items, ...ORDER_ITEMS] } : lesson)) }
  const bytes = Buffer.from(JSON.stringify(patched), 'utf8')
  return { read: (path) => (path === unit ? bytes : base.read(path)) }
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
