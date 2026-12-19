/**
 * Validates `content/` against the schema, computes the sizes and writes what the hub serves to
 * `dist/content/` (`catalog.json`, `modules/*.json`, `placement/*.json`).
 *
 *   tsx scripts/build-content.ts          build into dist/content
 *   tsx scripts/build-content.ts --check  validate and print the report, write nothing
 */
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildCatalog, matrixGaps, type ContentInput } from '../src/content-build/build-catalog.js'
import { ContentModuleSchema, LEVELS, coverageOf } from '../src/shared/content-schema.js'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const CONTENT = join(ROOT, 'content')
const OUT = join(ROOT, 'dist', 'content')

function readDir(dir: string): ContentInput[] {
  return readdirSync(join(CONTENT, dir))
    .filter((name) => name.endsWith('.json'))
    .toSorted()
    .map((name) => ({ file: `${dir}/${name}`, json: JSON.parse(readFileSync(join(CONTENT, dir, name), 'utf8')) as unknown }))
}

const check = process.argv.includes('--check')
const built = buildCatalog({ modules: readDir('modules'), placements: readDir('placement') }, new Date())

if (built.issues.length > 0) {
  for (const issue of built.issues) console.error(issue)
  process.exit(1)
}

for (const m of built.catalog.modules) {
  console.log(`${m.id}  v${m.version}  ${m.units} units, ${m.lessons} lessons, ${m.words} words  ${m.bytes} bytes`)
}
const cells = built.files
  .filter((f) => f.path.startsWith('modules/'))
  .flatMap((f) => coverageOf(ContentModuleSchema.parse(JSON.parse(f.content))))
for (const level of LEVELS) {
  if (!cells.some((c) => c.level === level)) continue
  console.log(`${level}: ${16 - matrixGaps(cells, level).length}/16 skill x topic cells covered`)
}

if (!check) {
  rmSync(OUT, { recursive: true, force: true })
  for (const file of built.files) {
    const target = join(OUT, file.path)
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, file.content)
  }
  console.log(`wrote ${built.files.length} files to dist/content`)
}
