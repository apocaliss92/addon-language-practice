/**
 * The content validator: every check, errors and warnings, plus a size and coverage report. Writes nothing.
 * Exits 1 on an error; a warning (a near-duplicate) is printed and does not fail.
 *
 *   npm run validate:content
 */
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildContent, coverageOf } from '../src/content-build/build.js'
import { describeFinding } from '../src/content-build/findings.js'
import { readTree } from '../src/content-build/read-tree.js'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const built = buildContent(readTree(join(ROOT, 'content')), new Date())

for (const finding of built.findings) console.log(describeFinding(finding))
for (const level of built.catalog.levels) {
  const bytes = level.units.reduce((n, u) => n + u.bytes, 0)
  const largest = Math.max(...level.units.map((u) => u.bytes))
  console.log(`${level.pair} ${level.level}  v${level.version}  ${level.units.length} units, ${level.units.reduce((n, u) => n + u.lessons, 0)} lessons, ${level.units.reduce((n, u) => n + u.exercises, 0)} exercises, ${level.units.reduce((n, u) => n + u.items, 0)} items, ${level.idioms?.count ?? 0} idioms  ${bytes} bytes (largest unit ${largest})`)
}
for (const row of coverageOf(built.models)) {
  console.log(`${row.pair} ${row.level}: lessons by topic ${JSON.stringify(row.topics)}, exercises by skill ${JSON.stringify(row.skills)}`)
}
const catalogBytes = Buffer.byteLength(JSON.stringify(built.catalog), 'utf8')
const errors = built.findings.filter((f) => f.severity === 'error').length
console.log(`catalog ${catalogBytes} bytes; ${errors} errors, ${built.findings.length - errors} warnings`)
process.exit(built.failed ? 1 : 0)
