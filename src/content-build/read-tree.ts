/** Reads `content/` from disk into the plain tree the build works on. The only file-system reader. */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { ContentTree, LevelTree, PairTree, SourceFile } from './tree.js'

const LEVEL_DIR = /^[a-c][12]$/
const PAIR_DIR = /^[a-z]{2}-[a-z]{2}$/

function source(root: string, relative: string): SourceFile | null {
  const path = join(root, relative)
  if (!existsSync(path)) return null
  try {
    return { file: relative, json: JSON.parse(readFileSync(path, 'utf8')) as unknown }
  } catch (error) {
    return { file: relative, json: { unreadable: error instanceof Error ? error.message : String(error) } }
  }
}

const dirs = (path: string): string[] => readdirSync(path).filter((name) => statSync(join(path, name)).isDirectory()).toSorted()

export function readTree(root: string): ContentTree {
  const pairs: PairTree[] = []
  for (const pair of existsSync(root) ? dirs(root).filter((d) => PAIR_DIR.test(d)) : []) {
    const levels: LevelTree[] = []
    for (const level of dirs(join(root, pair)).filter((d) => LEVEL_DIR.test(d))) {
      const index = source(root, `${pair}/${level}/index.json`)
      if (index === null) continue
      const units = readdirSync(join(root, pair, level))
        .filter((f) => f.endsWith('.json') && f !== 'index.json' && f !== 'idioms.json')
        .toSorted()
        .flatMap((f) => {
          const unit = source(root, `${pair}/${level}/${f}`)
          return unit === null ? [] : [unit]
        })
      levels.push({ level, index, units, idioms: source(root, `${pair}/${level}/idioms.json`) })
    }
    pairs.push({ pair, lock: source(root, `${pair}/ids.lock.json`), idMap: source(root, `${pair}/id-map.json`), placement: source(root, `${pair}/placement.json`), grammar: source(root, `${pair}/grammar.json`), levels })
  }
  return { pairs }
}
