/**
 * Measures the dictionary on real packs: what opening them costs in memory, how long a search and a word
 * page take, and how many of our own words the pack also has. Prints; writes nothing.
 *
 *   node --expose-gc --import tsx scripts/measure-dictionary.ts --packs <folder built by build-dictionary.ts> [--pair it-de]
 */
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildContent } from '../src/content-build/build.js'
import { readTree } from '../src/content-build/read-tree.js'
import { falseFriendsOf } from '../src/hub/dictionary/false-friends.js'
import { openInstalledPacks } from '../src/hub/dictionary/install.js'
import { loadOwn } from '../src/hub/dictionary/own.js'
import { createDictionary } from '../src/hub/dictionary/service.js'
import type { ContentSource } from '../src/hub/routes.js'
import { splitPair } from '../src/shared/content/common.js'
import { SearchQuerySchema } from '../src/shared/dictionary/schema.js'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const argOf = (name: string): string | null => {
  const index = process.argv.indexOf(`--${name}`)
  return index === -1 ? null : (process.argv[index + 1] ?? null)
}
const packsDir = argOf('packs')
if (packsDir === null) {
  console.error('--packs <folder> is required')
  process.exit(1)
}
const pair = argOf('pair') ?? 'it-de'
const parts = splitPair(pair)
if (parts === null) {
  console.error(`${pair} is not a pair`)
  process.exit(1)
}

const mb = (bytes: number): string => `${(bytes / 1024 / 1024).toFixed(1)} MB`
const settle = (): NodeJS.MemoryUsage => {
  globalThis.gc?.()
  return process.memoryUsage()
}
const stats = (times: readonly number[]): string => {
  const sorted = times.toSorted((a, b) => a - b)
  const at = (q: number): string => (sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] ?? 0).toFixed(2)
  return `n ${sorted.length}, median ${at(0.5)} ms, p95 ${at(0.95)} ms, max ${at(1)} ms`
}
const timed = <T>(times: number[], run: () => T): T => {
  const started = performance.now()
  const value = run()
  times.push(performance.now() - started)
  return value
}

const built = buildContent(readTree(join(ROOT, 'content')), new Date())
const files = new Map(built.files.map((file) => [file.path, Buffer.from(file.content, 'utf8')]))
const content: ContentSource = { read: (path) => files.get(path) ?? null }

const base = settle()
console.log(`baseline (content files in memory): rss ${mb(base.rss)}, heap ${mb(base.heapUsed)}`)

const ownStarted = performance.now()
const own = loadOwn(content, pair)
const afterOwn = settle()
console.log(`our own words of ${pair}: ${own?.byId.size ?? 0} items indexed in ${(performance.now() - ownStarted).toFixed(0)} ms, heap +${mb(afterOwn.heapUsed - base.heapUsed)}`)

const openStarted = performance.now()
const packs = await openInstalledPacks(packsDir, { info: () => undefined, warn: (message) => console.warn(message) })
const afterOpen = settle()
console.log(`${packs.sources().packs.length} packs verified (sha256) and opened in ${(performance.now() - openStarted).toFixed(0)} ms: rss +${mb(afterOpen.rss - afterOwn.rss)}`)

const dictionary = createDictionary({ content, packs, falseFriends: falseFriendsOf })
const words = [...(own?.byId.values() ?? [])].filter((word) => word.item.kind === 'word' && !word.item.term.includes(' '))
const search = (lang: string, q: string, offset = 0) => dictionary.search(SearchQuerySchema.parse({ pair, lang, q, offset }))

const exact: number[] = []
const inflected: number[] = []
const prefix1: number[] = []
const prefix3: number[] = []
const known: number[] = []
const deep: number[] = []
const pages: number[] = []
const ids: string[] = []
for (const [index, word] of words.slice(0, 1000).entries()) {
  const term = word.item.term
  const reply = timed(exact, () => search(parts.to, term))
  for (const hit of reply.hits.slice(0, 2)) ids.push(hit.id)
  timed(inflected, () => search(parts.to, word.forms.plural ?? word.forms.participle ?? `${term}en`))
  timed(prefix3, () => search(parts.to, term.slice(0, 3)))
  timed(known, () => search(parts.from, word.item.meaning.split(/[,;(]/)[0]?.trim() ?? term))
  if (index < 200) timed(prefix1, () => search(parts.to, term.slice(0, 1)))
  if (index < 200) timed(deep, () => search(parts.to, term.slice(0, 1), 480))
}
for (const id of ids.slice(0, 1000)) timed(pages, () => dictionary.word({ pair, id }))
console.log(`search, the word as typed:      ${stats(exact)}`)
console.log(`search, an inflected form:      ${stats(inflected)}`)
console.log(`search, three letters:          ${stats(prefix3)}`)
console.log(`search, one letter:             ${stats(prefix1)}`)
console.log(`search, one letter, offset 480: ${stats(deep)}`)
console.log(`search, in the known language:  ${stats(known)}`)
console.log(`word page:                      ${stats(pages)}`)
const afterRun = settle()
console.log(`after ${exact.length + inflected.length + prefix3.length + prefix1.length + deep.length + known.length} searches and ${pages.length} pages: rss +${mb(afterRun.rss - afterOwn.rss)} over the state before the packs, heap ${mb(afterRun.heapUsed)}`)

const pack = packs.get(parts.to, parts.from)
if (pack !== null) {
  for (const levels of [['A1', 'A2'], ['A1', 'A2', 'B1', 'B2', 'C1', 'C2']]) {
    const mine = words.filter((word) => levels.includes(word.item.level))
    const missing: string[] = []
    let same = 0
    let other = 0
    let viaForm = 0
    for (const word of mine) {
      const rows = pack.byFolds([word.fold, word.fold], 50)
      if (rows.some((row) => row.head === word.item.term && row.pos === word.pos)) same += 1
      else if (rows.length > 0) other += 1
      else if (pack.byForms([word.fold, word.fold], 1).length > 0) viaForm += 1
      else missing.push(word.item.term)
    }
    console.log(`our single words of ${levels.join('+')} in ${pack.head}-${pack.target}: ${mine.length}; same headword and part of speech ${same}, same headword under another part of speech or spelling ${other}, only as an inflected form ${viaForm}, not in the pack ${missing.length}`)
    if (levels.length === 2) console.log(`  not in the pack: ${missing.join(', ')}`)
  }
}
packs.close()
