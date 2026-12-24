import { copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { writePack } from '../../../dictionary-build/pack.js'
import { readWikdict } from '../../../dictionary-build/wikdict.js'
import { bilingual, GERMAN_ENTRIES, GERMAN_FORMS, GERMAN_GENDERS, GERMAN_ITALIAN, K, mono } from '../../../dictionary-build/__tests__/wikdict-fixture.js'
import { LICENCE_FILE, MANIFEST_FILE, PackManifestSchema, type PackManifest, type PackStamp, type PinnedPacks } from '../../../shared/dictionary/manifest.js'
import { PACK_FORMAT } from '../../../shared/dictionary/sources.js'
import { PART_SUFFIX } from '../folder.js'
import { openInstalledPacks, type InstalledPacks } from '../install.js'
import { packDir, stampOf } from './fixture.js'

const header = { format: PACK_FORMAT, source: 'wikdict', sourceDate: '2026-11-25', licence: 'CC BY-SA 4.0' } as const
const blank = (head: 'de' | 'it', target: 'de' | 'it'): PackStamp => ({ file: `${head}-${target}.sqlite`, head, target, bytes: 1, sha256: '0'.repeat(64), entries: 1, forms: 0 })
const log = { info: (): void => undefined, warn: (): void => undefined }

interface World {
  /** The folder of the hub: an older German pack, installed with its manifest. */
  readonly dir: string
  readonly old: PackStamp
  /** A newer build of both directions, and the list that pins it. */
  readonly fresh: string
  readonly pinned: PinnedPacks
}

function world(): World {
  const fresh = packDir()
  const pinned: PinnedPacks = { release: 'dictionary-packs-spec', ...header, packs: [stampOf(join(fresh, 'de-it.sqlite'), blank('de', 'it')), stampOf(join(fresh, 'it-de.sqlite'), blank('it', 'de'))] }
  const dir = mkdtempSync(join(tmpdir(), 'dict-swap-'))
  const { entries } = readWikdict({ bilingual: bilingual(GERMAN_ITALIAN), mono: mono(GERMAN_ENTRIES, GERMAN_GENDERS, GERMAN_FORMS), head: 'de', target: 'it' })
  const old = writePack(join(dir, 'de-it.sqlite'), entries, { head: 'de', target: 'it', sourceDate: '2025-01-01' })
  const manifest: PackManifest = { ...header, sourceDate: '2025-01-01', packs: [old] }
  writeFileSync(join(dir, MANIFEST_FILE), JSON.stringify(manifest))
  return { dir, old, fresh, pinned }
}

const pin = (w: World, file: string): PackStamp => {
  const found = w.pinned.packs.find((pack) => pack.file === file)
  if (found === undefined) throw new Error(`no ${file}`)
  return found
}

/** A checked download of a pinned pack, waiting beside the packs. */
function part(w: World, file: string): { readonly stamp: PackStamp; readonly from: string } {
  const from = join(w.dir, `${file}${PART_SUFFIX}`)
  copyFileSync(join(w.fresh, file), from)
  return { stamp: pin(w, file), from }
}

const manifestOf = (dir: string): PackManifest => PackManifestSchema.parse(JSON.parse(readFileSync(join(dir, MANIFEST_FILE), 'utf8')))

/** Runs the microtasks of an installation one at a time, telling the spec at each. */
async function watching(run: Promise<void>, look: () => void): Promise<void> {
  let over = false
  const done = run.finally(() => { over = true })
  while (!over) {
    look()
    await Promise.resolve()
  }
  await done
}

describe('putting downloaded packs in place', () => {
  it('replaces a pack and adds another while every direction that answered keeps answering: none is ever absent', async () => {
    const w = world()
    const packs = await openInstalledPacks(w.dir, log, { pinned: w.pinned })
    expect(packs.stamp('de', 'it')).toEqual(w.old)
    const seen = new Set<string>()
    await watching(packs.install([part(w, 'it-de.sqlite'), part(w, 'de-it.sqlite')]), () => {
      seen.add(packs.state('de', 'it'))
      expect(packs.get('de', 'it')?.byKey(K.fahrt)?.head).toBe('Fahrt')
    })
    expect([...seen]).toEqual(['ready'])
    expect(packs.stamp('de', 'it')).toEqual(pin(w, 'de-it.sqlite'))
    expect(packs.state('it', 'de')).toBe('ready')
    expect(manifestOf(w.dir)).toEqual({ ...header, packs: w.pinned.packs })
    expect(existsSync(join(w.dir, LICENCE_FILE))).toBe(true)
    // A question after the replacement is answered by the new file, and the look at it finds nothing wrong.
    expect(packs.get('de', 'it')?.byKey(K.fahrt)?.head).toBe('Fahrt')
    await packs.idle()
    expect(packs.state('de', 'it')).toBe('ready')
    packs.close()
  })

  it('keeps a direction on the pack it had when its file cannot be put in place, and still places the others', async () => {
    const w = world()
    const packs = await openInstalledPacks(w.dir, log, { pinned: w.pinned })
    const missing = { stamp: pin(w, 'de-it.sqlite'), from: join(w.dir, 'nothing-here.part') }
    await expect(packs.install([missing, part(w, 'it-de.sqlite')])).rejects.toThrow(/ENOENT/)
    expect(packs.stamp('de', 'it')).toEqual(w.old)
    expect(packs.get('de', 'it')?.byKey(K.fahrt)?.head).toBe('Fahrt')
    expect(packs.state('it', 'de')).toBe('ready')
    expect(manifestOf(w.dir).packs.map((pack) => pack.sha256).sort()).toEqual([w.old.sha256, pin(w, 'it-de.sqlite').sha256].sort())
    packs.close()
  })

  const killed: readonly (readonly [string, readonly string[]])[] = [
    ['before any rename', []],
    ['after the first rename', ['it-de.sqlite']],
    ['after the last rename, before the manifest', ['it-de.sqlite', 'de-it.sqlite']],
  ]
  it.each(killed)('a process killed %s leaves every pack the old one or the new one, usable at the next start', async (_when, renamed) => {
    const w = world()
    // What the killed process left: some downloads renamed into place, the manifest still the old one.
    for (const file of ['it-de.sqlite', 'de-it.sqlite']) part(w, file)
    for (const file of renamed) renameSync(join(w.dir, `${file}${PART_SUFFIX}`), join(w.dir, file))

    const packs = await openInstalledPacks(w.dir, log, { pinned: w.pinned })
    const german = renamed.includes('de-it.sqlite') ? pin(w, 'de-it.sqlite') : w.old
    expect(packs.state('de', 'it')).toBe('ready')
    expect(packs.stamp('de', 'it')).toEqual(german)
    expect(packs.get('de', 'it')?.byKey(K.fahrt)?.head).toBe('Fahrt')
    expect(packs.state('it', 'de')).toBe(renamed.includes('it-de.sqlite') ? 'ready' : 'absent')
    // The manifest says what was opened, so the packs still open under a later version that pins others.
    expect(manifestOf(w.dir).packs.map((pack) => pack.sha256).sort()).toEqual([german.sha256, ...(renamed.includes('it-de.sqlite') ? [pin(w, 'it-de.sqlite').sha256] : [])].sort())
    packs.close()
    const later = await openInstalledPacks(w.dir, log, { pinned: { ...w.pinned, packs: [] } })
    expect(later.stamp('de', 'it')).toEqual(german)
    later.close()
  })

  it('opens the pinned packs of a folder whose manifest was lost, and writes it again', async () => {
    const w = world()
    for (const file of ['it-de.sqlite', 'de-it.sqlite']) renameSync(part(w, file).from, join(w.dir, file))
    writeFileSync(join(w.dir, MANIFEST_FILE), '{not json')
    const packs = await openInstalledPacks(w.dir, log, { pinned: w.pinned })
    expect(packs.state('de', 'it')).toBe('ready')
    expect(packs.state('it', 'de')).toBe('ready')
    expect(manifestOf(w.dir).packs).toHaveLength(2)
    packs.close()
  })
})

describe('removing installed packs', () => {
  const both = async (w: World): Promise<InstalledPacks> => {
    const packs = await openInstalledPacks(w.dir, log, { pinned: w.pinned })
    await packs.install([part(w, 'it-de.sqlite')])
    return packs
  }

  it('closes the packs first, then takes them out of the manifest and deletes their files; the other directions stay', async () => {
    const w = world()
    const packs = await both(w)
    const held = packs.get('de', 'it')
    packs.remove([['de', 'it']])
    expect(() => held?.byKey(K.fahrt)).toThrow()
    expect(packs.get('de', 'it')).toBeNull()
    expect(packs.state('de', 'it')).toBe('absent')
    expect(existsSync(join(w.dir, 'de-it.sqlite'))).toBe(false)
    expect(packs.state('it', 'de')).toBe('ready')
    expect(manifestOf(w.dir).packs.map((pack) => pack.file)).toEqual(['it-de.sqlite'])
    await packs.idle()
    expect(packs.state('de', 'it')).toBe('absent')
    packs.close()
    const again = await openInstalledPacks(w.dir, log, { pinned: w.pinned })
    expect(again.state('de', 'it')).toBe('absent')
    expect(again.state('it', 'de')).toBe('ready')
    again.close()
  })
  it('deletes at start a pack file that neither the manifest nor the pinned list names, and nothing else', async () => {
    const w = world()
    // What a hub killed between the manifest and the deletion of a removed pack leaves, beside files that are not packs.
    writeFileSync(join(w.dir, 'it-de.sqlite'), 'a removed pack')
    writeFileSync(join(w.dir, 'fr-it.sqlite'), 'a pack of a pair nothing names')
    writeFileSync(join(w.dir, 'notes.sqlite'), 'not a pack name')
    writeFileSync(join(w.dir, `en-it.sqlite${PART_SUFFIX}`), 'a download under way')
    const lines: string[] = []
    const packs = await openInstalledPacks(w.dir, { info: (m) => void lines.push(m), warn: () => undefined }, { pinned: w.pinned })
    expect(readdirSync(w.dir).sort()).toEqual(['de-it.sqlite', `en-it.sqlite${PART_SUFFIX}`, MANIFEST_FILE, 'notes.sqlite'].sort())
    expect(lines.filter((line) => line.includes('is named by nothing')).map((line) => line.split(' ')[2]).sort()).toEqual(['fr-it.sqlite', 'it-de.sqlite'])
    expect(packs.state('de', 'it')).toBe('ready')
    expect(packs.state('it', 'de')).toBe('absent')
    packs.close()
  })

  it('deletes nothing at start while the manifest cannot be read: what was installed is not known', async () => {
    const w = world()
    writeFileSync(join(w.dir, 'fr-it.sqlite'), 'maybe an installed pack')
    writeFileSync(join(w.dir, MANIFEST_FILE), '{not json')
    const packs = await openInstalledPacks(w.dir, log, { pinned: w.pinned })
    expect(existsSync(join(w.dir, 'fr-it.sqlite')) && existsSync(join(w.dir, 'de-it.sqlite'))).toBe(true)
    packs.close()
  })
})
