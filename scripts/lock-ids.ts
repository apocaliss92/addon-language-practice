/**
 * Writes `content/<pair>/ids.lock.json`: the one command that changes the lock. The build only reads it.
 * Arguments are named, in any order (`src/content-build/lock-args.ts`):
 *
 *   npm run content:lock -- --pair it-de --first                    the first lock of a pair that has none
 *   npm run content:lock -- --pair en-it                            add the new ids
 *   npm run content:lock -- --pair en-it --remove bank-geld=merged  take a published id away, with the reason
 *   npm run content:lock -- --pair en-it --rename gesundhiet=gesundheit   a lemma respelled: progress follows
 */
import { existsSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readTree } from '../src/content-build/read-tree.js'
import { modelOf } from '../src/content-build/model.js'
import { updateLock, withRenames } from '../src/content-build/lock.js'
import { LOCK_USAGE, parseLockArgs } from '../src/content-build/lock-args.js'
import { IdMapSchema, IdsLockSchema } from '../src/shared/content/catalog.js'
import { describeFinding, type Finding } from '../src/content-build/findings.js'
import { firstLockBlockers } from '../src/content-build/first-lock.js'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
/** The content directory; `LANGUAGE_CONTENT_DIR` points the command somewhere else (a spec's copy). */
const CONTENT = process.env['LANGUAGE_CONTENT_DIR'] ?? join(ROOT, 'content')
const args = parseLockArgs(process.argv.slice(2))
const tree = readTree(CONTENT).pairs.find((p) => p.pair === args.pair)
if (args.errors.length > 0 || args.pair === null || tree === undefined) {
  for (const e of args.errors) console.error(e)
  if (args.pair !== null && tree === undefined) console.error(`no content for ${args.pair}`)
  console.error(LOCK_USAGE)
  process.exit(1)
}
const pair = args.pair
const lockFile = join(CONTENT, pair, 'ids.lock.json')
if (!existsSync(lockFile) && !args.first) {
  console.error(`${pair} has no lock yet. Create the first one with: npm run content:lock -- --pair ${pair} --first`)
  process.exit(1)
}
if (existsSync(lockFile) && args.first) {
  console.error(`${pair} already has a lock; leave out --first`)
  process.exit(1)
}
const parseIssues: Finding[] = []
const model = modelOf(tree, parseIssues)
if (model === null || parseIssues.length > 0) {
  for (const f of parseIssues) console.error(describeFinding(f))
  process.exit(1)
}
const { lock, problems } = updateLock(model, model.lock?.lock ?? null, { removals: args.removals, renames: args.renames })
if (problems.length > 0) {
  for (const p of problems) console.error(p)
  process.exit(1)
}
if (args.first) {
  const blockers = firstLockBlockers(model, tree, lock)
  if (blockers.length > 0) {
    for (const f of blockers) console.error(describeFinding(f))
    console.error(`${pair}: the content does not validate, so no lock was written. Fix the errors above, then run it again.`)
    process.exit(1)
  }
}
writeFileSync(lockFile, `${JSON.stringify(IdsLockSchema.parse(lock), null, 2)}\n`)
if (Object.keys(args.renames).length > 0) {
  const map = withRenames(model.idMap?.map ?? null, pair, args.renames)
  writeFileSync(join(CONTENT, pair, 'id-map.json'), `${JSON.stringify(IdMapSchema.parse(map), null, 2)}\n`)
}
console.log(`${pair}: ${Object.keys(lock.items).length} items, ${lock.lessons.length} lessons, ${lock.exercises.length} exercises, ${Object.keys(lock.stories).length} stories, ${lock.removed.length} removed, ${lock.renamed.length} renamed -> ${lockFile}`)
