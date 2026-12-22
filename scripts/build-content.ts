/**
 * Validates `content/` and writes what the hub serves to `dist/content/`: per pair and level an index,
 * one file per unit and the idiom deck, the placement test, and `catalog.json` with sizes, hashes and counts.
 *
 *   tsx scripts/build-content.ts   build into dist/content; any error stops it, nothing is written
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildContent } from '../src/content-build/build.js'
import { describeFinding } from '../src/content-build/findings.js'
import { readTree } from '../src/content-build/read-tree.js'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(ROOT, 'dist', 'content')

const built = buildContent(readTree(join(ROOT, 'content')), new Date())
for (const finding of built.findings) console.error(describeFinding(finding))
if (built.failed) {
  console.error('content has errors: nothing written')
  process.exit(1)
}
rmSync(OUT, { recursive: true, force: true })
for (const file of built.files) {
  const target = join(OUT, file.path)
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(target, file.content)
}
console.log(`wrote ${built.files.length} files to dist/content`)
