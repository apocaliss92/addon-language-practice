/**
 * The built bundle against the contract the viewer enforces, with no viewer: the bundle is built here,
 * evaluated as `new Function('require', 'module', 'exports', source)` with a `require` that provides ONLY
 * the host's module ids, and the root is rendered once against a fake React and a fake kit. A module the
 * app asks for that the host does not provide fails here, not on a phone.
 */
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildRnPlugin, RN_PLUGIN_HOST_MODULES } from '@dominevo/develop'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PLUGIN_HOST_API } from '../app-source.js'

/** `HOST_API` of `viewer/src/plugins/host-registry.ts` when the kit this addon builds against was published. */
const HOST_API = 22

interface Element {
  readonly type: unknown
  readonly props: Readonly<Record<string, unknown>>
}

interface Evaluated {
  readonly exports: { default?: unknown; hostApi?: unknown }
  readonly asked: readonly string[]
}

function evaluate(source: string, without: readonly string[] = []): Evaluated {
  const asked: string[] = []
  const react = {
    createElement: (type: unknown, props: Readonly<Record<string, unknown>> | null, ...children: unknown[]): Element => ({
      type,
      props: { ...(props ?? {}), children },
    }),
    Fragment: 'Fragment',
    createContext: (initial: unknown) => ({ Provider: 'Provider', Consumer: 'Consumer', initial }),
    useContext: () => null,
    useMemo: (factory: () => unknown): unknown => factory(),
    useState: <T,>(initial: T): [T, (next: T) => void] => [initial, () => undefined],
    useEffect: (): void => undefined,
    useCallback: (fn: unknown): unknown => fn,
    useRef: (initial: unknown): { current: unknown } => ({ current: initial }),
  }
  const kit = {
    AppSections: 'AppSections',
    useKitLanguage: () => ({ preference: 'system', resolved: 'it' }),
    useKitTheme: () => ({ colors: {}, spacing: {}, radius: {}, typography: { size: {}, weight: {} } }),
    useKitStorage: () => ({ ready: false, getItem: async () => null, setItem: async () => undefined, removeItem: async () => undefined }),
    useHubUrl: () => (path: string) => path,
    useAuthHeaders: () => () => undefined,
    advanceJob: (state: unknown) => state,
    JOB_QUEUED: { kind: 'queued' },
    logger: { warn: () => undefined },
    Button: 'Button',
    OptionRow: 'OptionRow',
    ProgressRing: 'ProgressRing',
    Row: 'Row',
    SaveDiscardBar: 'SaveDiscardBar',
    useKitFiles: () => null,
    useKitNetwork: () => null,
  }
  for (const name of without) delete (kit as Record<string, unknown>)[name]
  const hostModules: Readonly<Record<string, unknown>> = {
    react,
    'react-native': { View: 'View', Text: 'Text', ScrollView: 'ScrollView', Pressable: 'Pressable', TextInput: 'TextInput', StyleSheet: { create: (s: unknown) => s } },
    '@dominevo/viewer-kit': kit,
  }
  const hostRequire = (id: string): unknown => {
    asked.push(id)
    if (!(RN_PLUGIN_HOST_MODULES as readonly string[]).includes(id) || !(id in hostModules)) {
      throw new Error(`module ${id} is not provided by this app (host API ${HOST_API})`)
    }
    return hostModules[id]
  }
  const mod: { exports: { default?: unknown; hostApi?: unknown } } = { exports: {} }
  new Function('require', 'module', 'exports', source)(hostRequire, mod, mod.exports)
  return { exports: mod.exports, asked }
}

describe('the built native app', () => {
  let outDir = ''
  let source = ''
  beforeAll(async () => {
    outDir = mkdtempSync(join(tmpdir(), 'language-practice-'))
    await buildRnPlugin({ entry: join(__dirname, '..', 'rn-app', 'index.tsx'), outDir })
    source = readFileSync(join(outDir, 'index.native.js'), 'utf8')
  }, 60_000)
  afterAll(() => rmSync(outDir, { recursive: true, force: true }))

  it('ships the same source for native and web', () => {
    expect(readFileSync(join(outDir, 'index.web.js'), 'utf8')).toBe(source)
  })

  it('evaluates against a host that provides only the host ids, and declares the host API the manifest declares', () => {
    const { exports, asked } = evaluate(source)
    expect(typeof exports.default).toBe('function')
    expect(exports.hostApi).toBe(PLUGIN_HOST_API)
    expect(Number(exports.hostApi)).toBeLessThanOrEqual(HOST_API)
    expect([...new Set(asked)].sort()).toEqual(['@dominevo/viewer-kit', 'react', 'react-native'])
  })

  it('refuses to load on a host that lacks a kit piece it needs, and names it', () => {
    expect(() => evaluate(source, ['Button'])).toThrow(/"Button".*host API 22/)
  })

  it('has no top-level import, no import() and no jsx runtime: the phone evaluates a plain function body', () => {
    expect(source).not.toMatch(/^\s*import\s/m)
    expect(source).not.toMatch(/\bimport\(/)
    expect(source).not.toMatch(/react\/jsx-runtime/)
  })

  it("mounts the kit's AppSections with the sections that have a screen and a settings entry, in the viewer language", () => {
    const { exports } = evaluate(source)
    const Root = exports.default
    if (typeof Root !== 'function') throw new Error('no root')
    const provider = Root({ appId: 'language-practice', initialPath: '/' }) as Element
    // The provider holds the course's voice, which holds the sections.
    const voiceHolder = Array.isArray(provider.props.children) ? (provider.props.children[0] as Element) : (provider.props.children as Element)
    const sections = Array.isArray(voiceHolder.props.children) ? (voiceHolder.props.children[0] as Element) : (voiceHolder.props.children as Element)
    if (sections === null || sections === undefined) throw new Error('the provider has no AppSections child')
    expect(sections.type).toBe('AppSections')
    const list = sections.props.sections as readonly { id: string; label: string; icon: string }[]
    expect(list.map((s) => s.id)).toEqual(['lessons', 'today', 'review', 'dictionary'])
    expect(list.length).toBeLessThanOrEqual(4)
    expect(list.every((s) => s.icon.length > 0)).toBe(true)
    expect(list.map((s) => s.label)).toEqual(['Lezioni', 'Oggi', 'Ripasso', 'Dizionario'])
    expect(typeof (sections.props.settings as { render?: unknown }).render).toBe('function')
  })
})
