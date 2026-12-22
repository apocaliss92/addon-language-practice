import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

const ROOT = join(import.meta.dirname, '..', '..', '..')
const dirs: string[] = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** A copy of the real en-it content with no lock, as a pair about to be locked for the first time. */
function unlocked(): string {
  const dir = mkdtempSync(join(tmpdir(), 'lock-first-'))
  dirs.push(dir)
  cpSync(join(ROOT, 'content', 'en-it'), join(dir, 'en-it'), { recursive: true })
  rmSync(join(dir, 'en-it', 'ids.lock.json'))
  rmSync(join(dir, 'en-it', 'id-map.json'), { force: true })
  return dir
}

const runFirst = (dir: string) =>
  spawnSync('npx', ['tsx', 'scripts/lock-ids.ts', '--pair', 'en-it', '--first'], { cwd: ROOT, env: { ...process.env, LANGUAGE_CONTENT_DIR: dir }, encoding: 'utf8' })

describe('content:lock --first', () => {
  it('writes the lock of content that validates', () => {
    const dir = unlocked()
    const run = runFirst(dir)
    expect(run.status, run.stderr).toBe(0)
    expect(existsSync(join(dir, 'en-it', 'ids.lock.json'))).toBe(true)
  }, 60000)

  it('validates first, and writes no lock when the content has an error', () => {
    const dir = unlocked()
    const file = join(dir, 'en-it', 'a1', 'meeting-people.json')
    // a sense suffix on a lemma with one sense: it parses, the validator refuses it, and a lock would have published it
    writeFileSync(file, readFileSync(file, 'utf8').replace(/"id": "ciao"/g, '"id": "ciao-saluto"').replace(/^(\s*)"ciao"(,?)$/gm, '$1"ciao-saluto"$2'))
    const run = runFirst(dir)
    expect(run.status).toBe(1)
    expect(run.stderr).toContain('ERROR')
    expect(run.stderr).toContain('no lock was written')
    expect(existsSync(join(dir, 'en-it', 'ids.lock.json'))).toBe(false)
  }, 60000)
})
