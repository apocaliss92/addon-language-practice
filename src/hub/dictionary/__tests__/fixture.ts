/** Two small packs built by the real builder from fixture WikDict rows, and the sample course as the hub serves it. */
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildContent } from '../../../content-build/build.js'
import { writePack } from '../../../dictionary-build/pack.js'
import { readWikdict } from '../../../dictionary-build/wikdict.js'
import { bilingual, GERMAN_ENTRIES, GERMAN_FORMS, GERMAN_GENDERS, GERMAN_ITALIAN, mono, type TranslationRow } from '../../../dictionary-build/__tests__/wikdict-fixture.js'
import { sampleTree } from '../../../shared/content/__tests__/sample.js'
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
  const german = readWikdict({ bilingual: bilingual([...GERMAN_ITALIAN, ...EXTRA_GERMAN]), mono: mono([...GERMAN_ENTRIES, ['deu/kalt__Adjektiv__1', 'kalt', 'adjective']], GERMAN_GENDERS, GERMAN_FORMS), head: 'de', target: 'it' })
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
