import { appendFileSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { writePack } from '../../../dictionary-build/pack.js'
import { readWikdict } from '../../../dictionary-build/wikdict.js'
import { bilingual, GERMAN_ENTRIES, GERMAN_FORMS, GERMAN_GENDERS, GERMAN_ITALIAN, mono } from '../../../dictionary-build/__tests__/wikdict-fixture.js'
import { FalseFriendsFileSchema } from '../../../shared/dictionary/schema.js'
import { foldWord } from '../../../shared/dictionary/fold.js'
import { MANIFEST_FILE, type PackManifest } from '../../../shared/dictionary/manifest.js'
import { falseFriendsOf } from '../false-friends.js'
import { openInstalledPacks } from '../install.js'

function installed(): { readonly dir: string; readonly manifest: PackManifest } {
  const dir = mkdtempSync(join(tmpdir(), 'dict-install-'))
  const { entries } = readWikdict({ bilingual: bilingual(GERMAN_ITALIAN), mono: mono(GERMAN_ENTRIES, GERMAN_GENDERS, GERMAN_FORMS), head: 'de', target: 'it' })
  const stamp = writePack(join(dir, 'de-it.sqlite'), entries, { head: 'de', target: 'it', sourceDate: '2026-11-25' })
  const manifest: PackManifest = { format: 1, source: 'wikdict', sourceDate: '2026-11-25', licence: 'CC BY-SA 4.0', packs: [stamp] }
  writeFileSync(join(dir, MANIFEST_FILE), JSON.stringify(manifest))
  return { dir, manifest }
}

const logs = (): { readonly lines: string[]; readonly log: { info(m: string): void; warn(m: string): void } } => {
  const lines: string[] = []
  return { lines, log: { info: (m) => lines.push(`info ${m}`), warn: (m) => lines.push(`warn ${m}`) } }
}

describe('the packs installed on the hub', () => {
  it('opens a pack that is the file its manifest stamps, and lists it with the date of its source', async () => {
    const { dir } = installed()
    const { log } = logs()
    const packs = await openInstalledPacks(dir, log)
    expect(packs.get('de', 'it')?.byKey('wd.de.fahrt.n.1')?.head).toBe('Fahrt')
    expect(packs.get('it', 'de')).toBeNull()
    expect(packs.sources().packs).toEqual([{ source: 'wikdict', head: 'de', target: 'it', sourceDate: '2026-11-25', entries: expect.any(Number) }])
    expect(packs.sources().sources[0]).toMatchObject({ id: 'wikdict', licence: 'CC BY-SA 4.0', licenceUrl: 'https://creativecommons.org/licenses/by-sa/4.0/' })
    packs.close()
  })

  it('leaves closed a pack that is not the stamped file, and says so', async () => {
    const { dir } = installed()
    appendFileSync(join(dir, 'de-it.sqlite'), Buffer.alloc(4096))
    const { lines, log } = logs()
    const packs = await openInstalledPacks(dir, log)
    expect(packs.get('de', 'it')).toBeNull()
    expect(lines.join('\n')).toMatch(/warn dictionary pack de-it\.sqlite .* not opened/)
  })

  it('leaves closed a pack of the right size and the wrong bytes', async () => {
    const { dir } = installed()
    const bytes = readFileSync(join(dir, 'de-it.sqlite'))
    const last = bytes.length - 1
    bytes[last] = (bytes[last] ?? 0) ^ 0xff
    writeFileSync(join(dir, 'de-it.sqlite'), bytes)
    const packs = await openInstalledPacks(dir, logs().log)
    expect(packs.get('de', 'it')).toBeNull()
  })

  it('with no manifest opens nothing and says the dictionary is ours only', async () => {
    const { lines, log } = logs()
    const packs = await openInstalledPacks(mkdtempSync(join(tmpdir(), 'dict-none-')), log)
    expect(packs.get('de', 'it')).toBeNull()
    expect(packs.sources().packs).toEqual([])
    expect(lines).toEqual([expect.stringMatching(/^info no dictionary pack is installed/)])
  })
})

describe('the false friends of it-de', () => {
  it('reads, with at least forty certain ones and every doubtful one explained', () => {
    const file = falseFriendsOf('it-de')
    if (file === null) throw new Error('the list does not read')
    expect(FalseFriendsFileSchema.safeParse(file).success).toBe(true)
    expect(file.entries.filter((entry) => entry.doubt !== true).length).toBeGreaterThanOrEqual(40)
    for (const entry of file.entries.filter((e) => e.doubt === true)) expect(entry.note, entry.id).toBeDefined()
  })

  it('names each word once, on either side', () => {
    const entries = falseFriendsOf('it-de')?.entries ?? []
    for (const keyOf of [(e: (typeof entries)[number]) => e.id, (e: (typeof entries)[number]) => foldWord(e.word), (e: (typeof entries)[number]) => foldWord(e.looksLike)]) {
      const keys = entries.map(keyOf)
      expect(keys.filter((key, index) => keys.indexOf(key) !== index)).toEqual([])
    }
  })

  it('a pair with no list has none', () => {
    expect(falseFriendsOf('en-it')).toBeNull()
  })
})
