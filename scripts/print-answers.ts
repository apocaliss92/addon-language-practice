/**
 * Prints the answer key of one unit, "spoken or prompt => right option", for every choice, listening,
 * idiom-meaning and reading question, so it can be read line by line after the options were moved.
 *
 *   npm run content:answers -- it-de/meine-familie
 */
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describeKey, answerKeysOf } from '../src/content-build/answer-keys.js'
import { buildContent } from '../src/content-build/build.js'
import { readTree } from '../src/content-build/read-tree.js'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const target = process.argv.slice(2).find((a) => !a.startsWith('-')) ?? ''
const [pair, unit] = target.split('/')
if (pair === undefined || unit === undefined || unit === '') {
  console.error('usage: npm run content:answers -- <pair>/<unit>   (for example it-de/meine-familie)')
  process.exit(2)
}
const model = buildContent(readTree(join(ROOT, 'content')), new Date()).models.find((m) => m.pair === pair)
if (model === undefined) {
  console.error(`no pair ${pair}`)
  process.exit(2)
}
const keys = answerKeysOf(model, unit)
if (keys.length === 0) {
  console.error(`no choice or listening exercise in ${target}`)
  process.exit(2)
}
let lesson = ''
for (const k of keys) {
  if (k.lesson !== lesson) {
    lesson = k.lesson
    console.log(`\n== ${lesson}`)
  }
  console.log(describeKey(k))
}
