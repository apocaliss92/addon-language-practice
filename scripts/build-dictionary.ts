/**
 * Builds the dictionary packs from the WikDict SQLite files (https://www.wikdict.com/page/download), which
 * are not in this repository: download them into a folder of their own and name it here. The packs are data
 * under CC BY-SA 4.0, so they are written OUTSIDE the package, with their licence text and a manifest of
 * checksums; the hub opens a pack only when its checksum is the manifest's.
 *
 *   tsx scripts/build-dictionary.ts --source <folder of the WikDict files> --out <folder> --date <YYYY-MM-DD> [--packs de-it,it-de,en-it,it-en] [--reviewed <file>]
 *
 * `--date` is the date of the source files (their Last-Modified on the download server): it is written in
 * every pack and shown on the app's sources page. A pack `de-it` needs `de-it.sqlite3` and `de.sqlite3`; with
 * `it.sqlite3` beside them a translation Italian does not know is told from one it knows. `--reviewed` is the
 * list of known errors to leave out (default: `src/dictionary-build/data/reviewed.json`).
 * The same source files give the same bytes, so a rebuild can be checked against a published checksum.
 * Install on a hub as the README says ("Installing or replacing the packs"): never by copying over packs the
 * addon has open.
 *
 * `--pin <release tag>` writes the list the hub downloads by (`src/hub/dictionary/data/pinned-packs.json`)
 * from the folder named by `--out`, after checking every file of it against its manifest. With `--source`
 * the packs are built first; without it the folder is pinned as it is. Publish the files of the folder
 * under that tag, and never replace the files of a published tag: a rebuilt pack is a new tag.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
import { writePack } from '../src/dictionary-build/pack.js'
import { pinOf, PinRefused, pinText } from '../src/dictionary-build/pin.js'
import { ReviewedFileSchema, reviewedFor } from '../src/dictionary-build/reviewed.js'
import { DROP_RULES, readWikdict } from '../src/dictionary-build/wikdict.js'
import { splitPair } from '../src/shared/content/common.js'
import { LICENCE_FILE, MANIFEST_FILE, packFile, type PackManifest, type PackStamp } from '../src/shared/dictionary/manifest.js'
import { PACK_FORMAT, WIKDICT_SOURCE, packLicenceText } from '../src/shared/dictionary/sources.js'

const DEFAULT_PACKS = 'de-it,it-de,en-it,it-en'

function argOf(name: string): string | null {
  const index = process.argv.indexOf(`--${name}`)
  return index === -1 ? null : (process.argv[index + 1] ?? null)
}

function fail(message: string): never {
  console.error(message)
  process.exit(1)
}

const here = dirname(fileURLToPath(import.meta.url))
const PINNED_PATH = join(here, '..', 'src', 'hub', 'dictionary', 'data', 'pinned-packs.json')

/** Writes the pinned list of the addon from a built folder. */
function pin(folder: string, release: string): void {
  try {
    const pinned = pinOf(folder, release)
    writeFileSync(PINNED_PATH, pinText(pinned))
    console.log(`pinned ${pinned.packs.length} packs of ${release} in ${PINNED_PATH}: publish the files of ${folder} under that tag`)
  } catch (error) {
    fail(error instanceof PinRefused ? error.message : String(error))
  }
}

const out = argOf('out') ?? fail('--out <folder> is required')
const release = argOf('pin')
if (process.argv.includes('--pin') && release === null) fail('--pin <release tag> needs the tag the files are published under')
if (release !== null && argOf('source') === null) {
  pin(out, release)
  process.exit(0)
}
const source = argOf('source') ?? fail('--source <folder of the WikDict files> is required')
const date = argOf('date') ?? fail('--date <YYYY-MM-DD> (the date of the source files) is required')
if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) fail('--date is YYYY-MM-DD')
const names = (argOf('packs') ?? DEFAULT_PACKS).split(',')
const reviewedPath = argOf('reviewed') ?? join(here, '..', 'src', 'dictionary-build', 'data', 'reviewed.json')
const reviewedFile = ReviewedFileSchema.safeParse(JSON.parse(readFileSync(reviewedPath, 'utf8')))
if (!reviewedFile.success) fail(`${reviewedPath} is not a reviewed list: ${reviewedFile.error.issues[0]?.message ?? 'unreadable'}`)

mkdirSync(out, { recursive: true })
const stamps: PackStamp[] = []
for (const name of names) {
  const parts = splitPair(name)
  if (parts === null) fail(`${name} is not a pack name (<language of the headwords>-<language of the translations>)`)
  const { from: head, to: target } = parts
  const bilingualPath = join(source, `${name}.sqlite3`)
  const monoPath = join(source, `${head}.sqlite3`)
  if (!existsSync(bilingualPath)) fail(`${bilingualPath} is missing`)
  const targetPath = join(source, `${target}.sqlite3`)
  if (!existsSync(targetPath)) console.warn(`${targetPath} is missing: ${name} is built without telling a translation in a third language`)
  if (!existsSync(monoPath)) console.warn(`${monoPath} is missing: ${name} is built without parts of speech from the entries, genders and forms`)
  const started = Date.now()
  const bilingual = new DatabaseSync(bilingualPath, { readOnly: true })
  const mono = existsSync(monoPath) ? new DatabaseSync(monoPath, { readOnly: true }) : null
  const targetMono = existsSync(targetPath) ? new DatabaseSync(targetPath, { readOnly: true }) : null
  const { entries, report } = readWikdict({ bilingual, mono, targetMono, reviewed: reviewedFor(reviewedFile.data, head, target), head, target })
  bilingual.close()
  mono?.close()
  targetMono?.close()
  if (report.emptied.length > 0) fail(`${name}: the reviewed list leaves ${report.emptied.join(', ')} with no translation; write the right one in \`instead\` on that line`)
  const stamp = writePack(join(out, packFile(head, target)), entries, { head, target, sourceDate: date })
  stamps.push(stamp)
  const dropped = DROP_RULES.map((rule) => `${rule} ${report.dropped[rule]}`).join(', ')
  console.log(
    `${name}: ${report.entries} entries from ${report.rows} rows, ${report.senses} senses, ${stamp.forms} form keys, ${report.withGender} with gender, ${report.withForms} with principal forms; dropped: ${dropped}; ${report.archaicSenses} senses no longer in use; ${report.posRecovered} parts of speech taken from the language file; key collisions ${report.keyCollisions}; ${(stamp.bytes / 1024 / 1024).toFixed(1)} MB, sha256 ${stamp.sha256}, ${((Date.now() - started) / 1000).toFixed(1)} s`,
  )
}
const manifest: PackManifest = { format: PACK_FORMAT, source: WIKDICT_SOURCE.id, sourceDate: date, licence: WIKDICT_SOURCE.licence, packs: stamps }
writeFileSync(join(out, MANIFEST_FILE), `${JSON.stringify(manifest, null, 2)}\n`)
writeFileSync(join(out, LICENCE_FILE), packLicenceText(names.join(', '), date))
console.log(`wrote ${stamps.length} packs, ${MANIFEST_FILE} and ${LICENCE_FILE} to ${out}`)
if (release !== null) pin(out, release)
