/**
 * Writes `content/<pair>/ids.lock.json`: the one command that changes the lock. The build only reads it.
 *
 *   npm run content:lock -- en-it                               add the new ids
 *   npm run content:lock -- en-it --remove bank-geld=merged     take a published id away, with the reason
 */
import { writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readTree } from '../src/content-build/read-tree.js'
import { modelOf } from '../src/content-build/model.js'
import { updateLock } from '../src/content-build/lock.js'
import { IdsLockSchema } from '../src/shared/content/catalog.js'
import { describeFinding, type Finding } from '../src/content-build/findings.js'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const pair = args.find((a) => !a.startsWith('--'))
const removals: Record<string, string> = {}
args.forEach((a, i) => {
  if (a !== '--remove') return
  const [id, ...reason] = (args[i + 1] ?? '').split('=')
  if (id !== undefined && id !== '' && reason.length > 0) removals[id] = reason.join('=')
})
const tree = readTree(join(ROOT, 'content')).pairs.find((p) => p.pair === pair)
if (pair === undefined || tree === undefined) {
  console.error('usage: npm run content:lock -- <pair> [--remove <id>=<reason>]')
  process.exit(1)
}
const parseIssues: Finding[] = []
const model = modelOf(tree, parseIssues)
if (model === null || parseIssues.length > 0) {
  for (const f of parseIssues) console.error(describeFinding(f))
  process.exit(1)
}
const previous = model.lock?.lock ?? null
const { lock, problems } = updateLock(model, previous, removals)
if (problems.length > 0) {
  for (const p of problems) console.error(p)
  process.exit(1)
}
const file = join(ROOT, 'content', pair, 'ids.lock.json')
writeFileSync(file, `${JSON.stringify(IdsLockSchema.parse(lock), null, 2)}\n`)
console.log(`${pair}: ${Object.keys(lock.items).length} items, ${lock.lessons.length} lessons, ${lock.exercises.length} exercises, ${lock.removed.length} removed -> ${file}`)
