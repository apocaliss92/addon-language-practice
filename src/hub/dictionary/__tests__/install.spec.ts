import { appendFileSync, copyFileSync, existsSync, mkdtempSync, readFileSync, truncateSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { writePack } from '../../../dictionary-build/pack.js'
import { readWikdict } from '../../../dictionary-build/wikdict.js'
import { bilingual, K, GERMAN_ENTRIES, GERMAN_FORMS, GERMAN_GENDERS, GERMAN_ITALIAN, mono } from '../../../dictionary-build/__tests__/wikdict-fixture.js'
import { FalseFriendsFileSchema } from '../../../shared/dictionary/schema.js'
import { foldWord } from '../../../shared/dictionary/fold.js'
import { PACK_FORMAT } from '../../../shared/dictionary/sources.js'
import { MANIFEST_FILE, type PackManifest } from '../../../shared/dictionary/manifest.js'
import { falseFriendsOf } from '../false-friends.js'
import { openInstalledPacks } from '../install.js'
import { openPack } from '../pack.js'
import { loadOwn } from '../own.js'
import { buildContent } from '../../../content-build/build.js'
import { readTree } from '../../../content-build/read-tree.js'
import { createDictionary } from '../service.js'
import { SearchQuerySchema, type SearchReply } from '../../../shared/dictionary/schema.js'
import { installedWithBadRow, packDir, sampleContent } from './fixture.js'

function installed(): { readonly dir: string; readonly manifest: PackManifest } {
  const dir = mkdtempSync(join(tmpdir(), 'dict-install-'))
  const { entries } = readWikdict({ bilingual: bilingual(GERMAN_ITALIAN), mono: mono(GERMAN_ENTRIES, GERMAN_GENDERS, GERMAN_FORMS), head: 'de', target: 'it' })
  const stamp = writePack(join(dir, 'de-it.sqlite'), entries, { head: 'de', target: 'it', sourceDate: '2026-11-25' })
  const manifest: PackManifest = { format: PACK_FORMAT, source: 'wikdict', sourceDate: '2026-11-25', licence: 'CC BY-SA 4.0', packs: [stamp] }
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
    expect(packs.get('de', 'it')?.byKey(K.fahrt)?.head).toBe('Fahrt')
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

  it('leaves closed a file that holds another direction than its name says: a search never reads the wrong language', async () => {
    const { dir, manifest } = installed()
    copyFileSync(join(dir, 'de-it.sqlite'), join(dir, 'it-de.sqlite'))
    const swapped: PackManifest = { ...manifest, packs: manifest.packs.map((stamp) => ({ ...stamp, file: 'it-de.sqlite', head: 'it', target: 'de' })) }
    writeFileSync(join(dir, MANIFEST_FILE), JSON.stringify(swapped))
    const { lines, log } = logs()
    const packs = await openInstalledPacks(dir, log)
    expect(packs.get('it', 'de')).toBeNull()
    expect(packs.get('de', 'it')).toBeNull()
    expect(packs.state('it', 'de')).toBe('damaged')
    expect(packs.sources().packs).toEqual([])
    // The copy left under the other name is named by nothing any more, and goes.
    expect(lines).toEqual(['warn dictionary pack it-de.sqlite is de-it, not what its name says: not opened', 'info dictionary pack de-it.sqlite is named by nothing (not in the manifest, not the pinned file) and is deleted'])
  })

  it('refuses whole a manifest that points a direction at the file of another', async () => {
    const { dir, manifest } = installed()
    writeFileSync(join(dir, MANIFEST_FILE), JSON.stringify({ ...manifest, packs: manifest.packs.map((stamp) => ({ ...stamp, head: 'it', target: 'de' })) }))
    const { lines, log } = logs()
    const packs = await openInstalledPacks(dir, log)
    expect(packs.get('it', 'de')).toBeNull()
    expect(packs.get('de', 'it')).toBeNull()
    expect(packs.state('it', 'de')).toBe('damaged')
    expect(lines).toEqual([expect.stringMatching(/^warn the dictionary manifest in .* cannot be read/)])
  })

  it('opens a pack to read only: a path with no file is refused and no file is made there', () => {
    const path = join(mkdtempSync(join(tmpdir(), 'dict-nofile-')), 'de-it.sqlite')
    expect(() => openPack(path)).toThrow(/cannot open/)
    expect(existsSync(path)).toBe(false)
  })

  it('with no manifest opens nothing and says the dictionary is ours only', async () => {
    const { lines, log } = logs()
    const packs = await openInstalledPacks(mkdtempSync(join(tmpdir(), 'dict-none-')), log)
    expect(packs.get('de', 'it')).toBeNull()
    expect(packs.sources().packs).toEqual([])
    expect(lines).toEqual([expect.stringMatching(/^info no dictionary pack is installed/)])
  })
})

describe('what the app is told about a direction', () => {
  it('ready for an open pack, absent with no manifest, damaged for a pack the boot check refused', async () => {
    const { dir } = installed()
    const good = await openInstalledPacks(dir, logs().log)
    expect(good.state('de', 'it')).toBe('ready')
    expect(good.state('it', 'de')).toBe('absent')
    good.close()
    expect((await openInstalledPacks(mkdtempSync(join(tmpdir(), 'dict-none-')), logs().log)).state('de', 'it')).toBe('absent')
    appendFileSync(join(dir, 'de-it.sqlite'), Buffer.alloc(4096))
    const refused = await openInstalledPacks(dir, logs().log)
    expect(refused.state('de', 'it')).toBe('damaged')
    expect(refused.state('it', 'de')).toBe('absent')
  })

  it('a manifest that cannot be read: nothing is opened, one warning, and every direction is damaged, not absent', async () => {
    for (const text of ['{not json', JSON.stringify({ format: 1, packs: 'no' })]) {
      const { dir } = installed()
      writeFileSync(join(dir, MANIFEST_FILE), text)
      const { lines, log } = logs()
      const packs = await openInstalledPacks(dir, log)
      expect(packs.get('de', 'it')).toBeNull()
      expect(packs.state('de', 'it')).toBe('damaged')
      expect(lines).toEqual([expect.stringMatching(/^warn the dictionary manifest in .* cannot be read: no pack is opened/)])
    }
  })

  it('a manifest that lists a direction twice is refused whole: no pack is opened twice and none is listed twice', async () => {
    const { dir, manifest } = installed()
    writeFileSync(join(dir, MANIFEST_FILE), JSON.stringify({ ...manifest, packs: [...manifest.packs, ...manifest.packs] }))
    const { lines, log } = logs()
    const packs = await openInstalledPacks(dir, log)
    expect(packs.get('de', 'it')).toBeNull()
    expect(packs.state('de', 'it')).toBe('damaged')
    expect(packs.sources().packs).toEqual([])
    expect(lines).toEqual([expect.stringMatching(/^warn the dictionary manifest in .* cannot be read: no pack is opened/)])
  })
})

describe('a pack that goes bad while the hub runs', () => {
  const search = (dict: ReturnType<typeof createDictionary>, q: string): SearchReply => dict.search(SearchQuerySchema.parse({ pair: 'it-de', lang: 'de', q }))

  it('a row that cannot be read closes that direction with one clear log, and every search still answers, from our own words', async () => {
    const { lines, log } = logs()
    const packs = await openInstalledPacks(installedWithBadRow(), log)
    const dict = createDictionary({ content: sampleContent(), packs, falseFriends: () => null })
    const fine = search(dict, 'machen')
    expect(fine).toMatchObject({ full: true, pack: 'ready' })
    expect(fine.hits.map((hit) => hit.id)).toContain(K.machen)
    const warnings = (): string[] => lines.filter((line) => line.startsWith('warn'))
    expect(warnings()).toEqual([])

    const hit = search(dict, 'Fahrt')
    expect(hit).toMatchObject({ full: false, pack: 'damaged' })
    expect(hit.hits.every((found) => found.source === 'own')).toBe(true)
    expect(warnings()).toEqual([expect.stringMatching(/^warn dictionary pack de-it\.sqlite .*closed.*until the addon is restarted/)])
    expect(packs.get('de', 'it')).toBeNull()
    expect(packs.state('de', 'it')).toBe('damaged')
    expect(packs.sources().packs).toEqual([])

    expect(search(dict, 'machen')).toMatchObject({ full: false, pack: 'damaged' })
    expect(dict.word({ pair: 'it-de', id: K.machen })).toEqual({ found: false, full: false, pack: 'damaged' })
    expect(warnings()).toHaveLength(1)
  })

  it('a word page that reaches the bad row answers "not found, pack damaged" instead of throwing', async () => {
    const packs = await openInstalledPacks(installedWithBadRow(), logs().log)
    const dict = createDictionary({ content: sampleContent(), packs, falseFriends: () => null })
    expect(dict.word({ pair: 'it-de', id: K.fahrt })).toEqual({ found: false, full: false, pack: 'damaged' })
  })

  it('a pack changed on disk is closed by the look its next question starts: no question waits for the disk', async () => {
    const { dir } = installed()
    const { lines, log } = logs()
    const packs = await openInstalledPacks(dir, log, { checkEveryMs: 0 })
    const dict = createDictionary({ content: sampleContent(), packs, falseFriends: () => null })
    expect(search(dict, 'machen').pack).toBe('ready')
    await packs.idle()
    // Only the date of the file changes: every statement still reads, so nothing but the look at the file can notice.
    utimesSync(join(dir, 'de-it.sqlite'), new Date(), new Date(Date.now() + 60_000))
    // The question that follows is answered without waiting for the disk; the look it started closes the pack.
    expect(search(dict, 'machen').pack).toBe('ready')
    await packs.idle()
    const reply = search(dict, 'cane')
    expect(reply).toMatchObject({ full: false, pack: 'damaged' })
    expect(reply.hits.filter((found) => found.source === 'wikdict')).toEqual([])
    expect(lines.filter((line) => line.startsWith('warn'))).toEqual([expect.stringMatching(/de-it\.sqlite .*changed on disk/)])
  })

  it('the file is looked at once per interval however many questions come, and never inside a question', async () => {
    const { dir } = installed()
    let looks = 0
    const packs = await openInstalledPacks(dir, logs().log, { checkEveryMs: 60_000, onCheck: () => (looks += 1) })
    const dict = createDictionary({ content: sampleContent(), packs, falseFriends: () => null })
    for (const q of ['m', 'ma', 'mac', 'mach', 'mache', 'machen']) {
      search(dict, q)
      await packs.idle()
    }
    // One look per direction asked (de-it), not one per statement or per keystroke.
    expect(looks).toBe(1)
  })

  it('a pack overwritten in place stops answering: by a statement that fails or by the look at the file, whichever comes first', async () => {
    const { dir } = installed()
    const { lines, log } = logs()
    const packs = await openInstalledPacks(dir, log, { checkEveryMs: 0 })
    const dict = createDictionary({ content: sampleContent(), packs, falseFriends: () => null })
    expect(search(dict, 'machen').pack).toBe('ready')
    await packs.idle()
    copyFileSync(join(packDir(), 'it-de.sqlite'), join(dir, 'de-it.sqlite'))
    search(dict, 'cane')
    await packs.idle()
    expect(search(dict, 'cane')).toMatchObject({ full: false, pack: 'damaged' })
    expect(lines.filter((line) => line.startsWith('warn'))).toEqual([expect.stringMatching(/de-it\.sqlite .*(changed on disk|cannot be read)/)])
  })

  it('a truncated pack never makes a search throw', async () => {
    const { dir } = installed()
    const packs = await openInstalledPacks(dir, logs().log)
    const dict = createDictionary({ content: sampleContent(), packs, falseFriends: () => null })
    truncateSync(join(dir, 'de-it.sqlite'), 4096)
    expect(() => search(dict, 'Fahrt')).not.toThrow()
    expect(search(dict, 'Hund')).toMatchObject({ full: false, pack: 'damaged' })
  })
})

describe('the false friends of it-de', () => {
  it('reads, with at least forty certain ones and every doubtful one explained', () => {
    const file = falseFriendsOf('it-de')
    if (file === null) throw new Error('the list does not read')
    expect(FalseFriendsFileSchema.safeParse(file).success).toBe(true)
    expect(file.entries.filter((entry) => entry.doubt !== true).length).toBeGreaterThanOrEqual(40)
    for (const entry of file.entries.filter((e) => e.doubt === true)) {
      // Each note is written in both languages of the app, and the Italian one is not the English one left as it was.
      expect(entry.note?.it, entry.id).toBeTruthy()
      expect(entry.note?.en, entry.id).toBeTruthy()
      expect(entry.note?.it, entry.id).not.toBe(entry.note?.en)
    }
    // Karte and carta share most of their meanings: told as a pair to watch, never as a plain false friend.
    expect(file.entries.find((entry) => entry.id === 'karte-carta')?.doubt).toBe(true)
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

describe('our own words, read from the content as it is built', () => {
  const built = buildContent(readTree(fileURLToPath(new URL('../../../../content', import.meta.url))), new Date('2026-12-23T00:00:00Z'))
  const files = new Map(built.files.map((file) => [file.path, Buffer.from(file.content)]))

  it('every unit of every pair reads: an exercise field the dictionary does not know would drop all our words with only a warning', () => {
    expect(built.failed).toBe(false)
    const pairs = [...new Set(built.catalog.levels.map((level) => level.pair))]
    expect(pairs.length).toBeGreaterThan(0)
    expect([...files.values()].some((file) => file.includes('"optionsIn"'))).toBe(true)
    for (const pair of pairs) {
      const own = loadOwn({ read: (path) => files.get(path) ?? null }, pair)
      expect(own?.unreadable, pair).toEqual([])
      expect(own?.byId.size, pair).toBeGreaterThan(0)
    }
  })
})
