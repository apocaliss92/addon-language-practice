import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { AppDeclarationSchema, validateAddonDataFolders } from '@dominevo/types'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { APP_ID, buildApp, PLUGIN_HOST_API } from '../app-source.js'
import { buildContent } from '../content-build/build.js'
import { readTree } from '../content-build/read-tree.js'
import { BACKEND_ACCESS, CONTENT_PATH, DICTIONARY_DIR } from '../language-practice.addon.js'
import { reviewTargetOf } from '../shared/landing.js'
import { PLUGIN_NATIVE_ASSET, PLUGIN_WEB_ASSET, readPluginVersion, readRequiredServer } from '../plugin-version.js'

const ManifestShape = z.object({
  version: z.string(),
  keywords: z.array(z.string()),
  dominevo: z.object({ addons: z.array(z.object({ id: z.string(), capabilities: z.array(z.object({ name: z.string() })), dataFolders: z.unknown() })) }),
})
const manifest = ManifestShape.parse(JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')))

function packageDirWithBundles(built: boolean, native = 'native v1'): string {
  const dir = mkdtempSync(join(tmpdir(), 'language-practice-pkg-'))
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'x', version: '1.2.3' }))
  if (built) {
    mkdirSync(join(dir, 'dist', 'rn-app'), { recursive: true })
    writeFileSync(join(dir, PLUGIN_NATIVE_ASSET), native)
    writeFileSync(join(dir, PLUGIN_WEB_ASSET), 'web v1')
  }
  return dir
}

describe('manifest', () => {
  it('declares the one addon, its capabilities, and the keyword discovery uses', () => {
    expect(manifest.dominevo.addons.map((a) => [a.id, a.capabilities.map((c) => c.name)])).toEqual([[APP_ID, ['app-source', 'notification-answers']]])
    expect(manifest.keywords).toContain('dominevo-addon')
  })

  it('keeps the dictionary packs out of the system backup: they are rebuildable data, and an undeclared folder is always archived', () => {
    const folders = validateAddonDataFolders(APP_ID, manifest.dominevo.addons[0]?.dataFolders)
    // The two names the README's replacement uses while a new set of packs is put in place are 76 MB each.
    expect(folders.map((folder) => [folder.path, folder.policy])).toEqual([[DICTIONARY_DIR, 'never'], [`${DICTIONARY_DIR}.new`, 'never'], [`${DICTIONARY_DIR}.old`, 'never']])
  })
})

describe('routes', () => {
  it('are open to a person with a normal login: "authenticated" is for administrators and kept a learner out with a 403', () => {
    expect(BACKEND_ACCESS).toBe('viewer')
  })
})

describe('app declaration', () => {
  it('is a valid rn-plugin entry for the host API the bundle needs, pointing at the two built bundles', () => {
    const [app] = buildApp('1.2.3+abc')
    expect(AppDeclarationSchema.parse(app)).toMatchObject({
      id: APP_ID,
      entry: { kind: 'rn-plugin', native: PLUGIN_NATIVE_ASSET, web: PLUGIN_WEB_ASSET, hostApi: PLUGIN_HOST_API, version: '1.2.3+abc' },
    })
  })

  it('declares host API 22: the file store and the kit pieces of a shell app are not in an older viewer', () => {
    const [app] = buildApp('1.2.3+abc')
    expect(PLUGIN_HOST_API).toBe(22)
    expect(app?.entry).toMatchObject({ hostApi: 22 })
  })

  it('declares no app until the bundles are built', () => {
    expect(buildApp(null)).toEqual([])
    const dir = packageDirWithBundles(false)
    try {
      expect(readPluginVersion(dir)).toBeNull()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('changes the cache key when a bundle is rebuilt under the same package version', () => {
    const a = packageDirWithBundles(true, 'native v1')
    const b = packageDirWithBundles(true, 'native v2')
    try {
      expect(readPluginVersion(a)).toMatch(/^1\.2\.3\+[0-9a-f]{12}$/)
      expect(readPluginVersion(b)).not.toBe(readPluginVersion(a))
    } finally {
      rmSync(a, { recursive: true, force: true })
      rmSync(b, { recursive: true, force: true })
    }
  })
})

describe('the study reminder', () => {
  const source = readFileSync(new URL('../language-practice.addon.ts', import.meta.url), 'utf8')

  it('takes the answers of a notification: the capability is in the manifest and a provider is registered for it', () => {
    expect(manifest.dominevo.addons[0]?.capabilities.map((c) => c.name)).toEqual(['app-source', 'notification-answers'])
    expect(source).toContain('{ capability: notificationAnswersCapability, provider: answers }')
  })

  it('is raised to the person, not as an event a rule would have to pick up', () => {
    expect(source).toContain('ctx.api.notificationSend.raise.mutate(input)')
    expect(source).not.toMatch(/emitAddonEvent|defineAddonEvents|eventKinds/)
  })

  it('opens a target of a kind the app declares it accepts', () => {
    const [app] = buildApp('1.2.3+abc')
    expect(app?.acceptsTargets).toEqual([reviewTargetOf('it-de').split(':')[0]])
  })

  it('names the hub server it needs from the manifest, the one place the number is written', () => {
    // 0.1.287 is the first server that takes `content.summary`, the line above the questions; an older one refuses the unknown key.
    expect(readRequiredServer(fileURLToPath(new URL('../..', import.meta.url)))).toBe('>=0.1.287')
    const bare = packageDirWithBundles(false)
    try {
      expect(readRequiredServer(bare)).toBeNull()
    } finally {
      rmSync(bare, { recursive: true, force: true })
    }
  })
})

describe('the README', () => {
  it('names the same hub server as the manifest', () => {
    const readme = readFileSync(new URL('../../README.md', import.meta.url), 'utf8')
    const needed = readRequiredServer(fileURLToPath(new URL('../..', import.meta.url)))?.replace('>=', '')
    expect(readme).toContain(`needs server ${needed} or later`)
  })
})

describe('the id maps of the content', () => {
  const source = readFileSync(new URL('../language-practice.addon.ts', import.meta.url), 'utf8')
  it('are loaded from the served content before the progress store reads a single document', () => {
    const loaded = source.indexOf('await loadHubIdMaps(contentSource)')
    expect(loaded).toBeGreaterThan(-1)
    expect(loaded).toBeLessThan(source.indexOf('await store.init()'))
    expect(source).toContain('content: contentSource')
  })

  it('say what they could not use (warn) and which pairs have none (one info line)', () => {
    expect(source).toMatch(/maps\.failures\) ctx\.logger\.warn/)
    expect(source).toMatch(/maps\.absent\) ctx\.logger\.info/)
  })

  it('are served by the same content filter that serves the build, so the phone can ask for them', () => {
    expect(source).toMatch(/CONTENT_PATH = [^\n]*id-map/)
  })
})

describe('the served content', () => {
  it('lets through every kind of file the build writes, the grammar spine included (without it the topics read as long rule summaries)', () => {
    for (const path of ['catalog.json', 'it-de/placement.json', 'en-it/id-map.json', 'it-de/grammar.json', 'it-de/a1/index.json', 'it-de/a1/kennenlernen.json', 'it-de/a1/idioms.json']) expect(CONTENT_PATH.test(path), path).toBe(true)
  })

  it('lets through every file the build of the real course writes, the stories and their list included', () => {
    const built = buildContent(readTree(fileURLToPath(new URL('../../content', import.meta.url))), new Date(0))
    expect(built.files.some((file) => file.path === 'it-de/stories/index.json')).toBe(true)
    expect(built.files.filter((file) => !CONTENT_PATH.test(file.path)).map((file) => file.path)).toEqual([])
  }, 120_000)

  it('refuses a path that leaves the content folder', () => {
    for (const path of ['../secret.json', 'it-de/../../x.json', 'it-de/grammar.json/x', 'it-de/a1/../grammar.txt', 'it-de/stories/../grammar.json', 'it-de/stories/a/b.json', 'stories/index.json']) expect(CONTENT_PATH.test(path), path).toBe(false)
  })
})

describe('the phone', () => {
  it('reads the id map of every pair of the catalog it just read', () => {
    const api = readFileSync(new URL('../rn-app/api.ts', import.meta.url), 'utf8')
    expect(api).toContain('loadIdMaps(pairsOfCatalog(raw)')
    expect(api).toContain('/idmap/')
    const practice = readFileSync(new URL('../rn-app/practice.tsx', import.meta.url), 'utf8')
    // what the phone already held moves to the new ids when the maps arrive with the catalog, and again when a sync returns
    expect(practice).toMatch(/withCurrentIds\(current, newId\)[\s\S]{0,80}commit\(moved\)/)
    expect(practice).toContain('adoptRemote(applyIdMap(latest.progress, map)')
    expect(readFileSync(new URL('../rn-app/practice.tsx', import.meta.url), 'utf8')).toContain('setCatalogAsk(catalogAskOf(error))')
  })
})

describe('the dictionary', () => {
  const source = readFileSync(new URL('../language-practice.addon.ts', import.meta.url), 'utf8')
  it('opens its packs under the data folder of the addon, the one the manifest keeps out of the backup', () => {
    expect(source).toContain('openInstalledPacks(join(ctx.dataDir, DICTIONARY_DIR)')
    expect(source).toContain('createPackDownloads({ dir: join(ctx.dataDir, DICTIONARY_DIR), baseUrl: PACK_RELEASE_URL, pinned: PINNED_PACKS,')
  })

  it('answers from the same served content as the lessons and the same packs it credits, and says what it could not read', () => {
    expect(source).toMatch(/createDictionary\(\{ content: contentSource, packs, falseFriends: falseFriendsOf, log: \(message\) => ctx\.logger\.warn\(message\) \}\)/)
    expect(source).toMatch(/dictionary: \{ search: dictionary\.search, word: dictionary\.word, [^\n]*sources: \(\) => packs\.sources\(\), pack: \{ status: downloads\.status, ask: downloads\.ask \} \}/)
  })

  it('closes the packs when the addon stops, so a replaced file is not held open', () => {
    expect(source).toMatch(/onShutdown\(\)[\s\S]{0,200}await this\.downloads\?\.stop\(\)[\s\S]{0,80}this\.packs\?\.close\(\)/)
  })
})
