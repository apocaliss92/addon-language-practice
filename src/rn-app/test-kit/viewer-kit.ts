/**
 * `@dominevo/viewer-kit` for the specs (`vitest.config.ts` points the package here; the real one is given
 * by the viewer at run time and ships types only). The components are plain names the spec renderer keeps
 * as nodes; the hooks answer from `host`, which a spec sets before it draws and may change between passes.
 */
export interface FakeStorage {
  ready: boolean
  readonly items: Map<string, string>
  getItem(key: string): Promise<string | null>
  setItem(key: string, value: string): Promise<void>
  removeItem(key: string): Promise<void>
}

function storage(): FakeStorage {
  const items = new Map<string, string>()
  const guard = (self: FakeStorage): void => {
    if (!self.ready) throw new Error('the storage is not ready')
  }
  const self: FakeStorage = {
    ready: true,
    items,
    getItem: async (key) => {
      guard(self)
      return items.get(key) ?? null
    },
    setItem: async (key, value) => {
      guard(self)
      items.set(key, value)
    },
    removeItem: async (key) => {
      guard(self)
      items.delete(key)
    },
  }
  return self
}

const scale = (): Readonly<Record<string, number>> => new Proxy({}, { get: () => 0 })
const names = (): Readonly<Record<string, string>> => new Proxy({}, { get: (_target, name) => String(name) })
const theme = { mode: 'dark', colors: names(), spacing: scale(), radius: scale(), typography: { size: scale(), weight: names() } }

export interface FakeHost {
  language: string
  network: { readonly kind: string } | null
  storage: FakeStorage
  /** What the next confirm dialog answers. */
  confirm: boolean
  readonly confirms: unknown[]
  readonly notices: unknown[]
  readonly opened: string[]
  /** What the app was opened with: a new object at every opening. */
  launch: Readonly<Record<string, string>>
}

export const host: FakeHost = { language: 'it', network: { kind: 'online' }, storage: storage(), confirm: true, confirms: [], notices: [], opened: [], launch: {} }

export function resetHost(): void {
  host.language = 'it'
  host.network = { kind: 'online' }
  host.storage = storage()
  host.confirm = true
  host.confirms.length = 0
  host.notices.length = 0
  host.opened.length = 0
  host.launch = {}
}

export const logger = { debug: (): void => undefined, info: (): void => undefined, warn: (): void => undefined, error: (): void => undefined }

export const useKitTheme = (): typeof theme => theme
export const useKitLanguage = (): { readonly preference: string; readonly resolved: string } => ({ preference: host.language, resolved: host.language })
export const useKitNetwork = (): FakeHost['network'] => host.network
export const useKitStorage = (_namespace: string): FakeStorage => host.storage
export const useKitFiles = (): null => null
export const useKitLaunchParams = (): Readonly<Record<string, string>> => host.launch
export const useConfirm = () => async (question: unknown): Promise<boolean> => {
  host.confirms.push(question)
  return host.confirm
}
export const useNotice = () => (notice: unknown): void => {
  host.notices.push(notice)
}
export const useAppSectionsHidden = (_hidden: boolean): void => undefined
export const useHostBack = (_back: () => boolean): void => undefined
export const useHubUrl = () => (path: string): string => `https://hub.example.com${path}`
export const useAuthHeaders = () => (_url: string): Readonly<Record<string, string>> => ({})

export const AppSections = 'AppSections'
export const Button = 'Button'
export const EmptyState = 'EmptyState'
export const FilterChips = 'FilterChips'
export const Icon = 'Icon'
export const KitScreenScroll = 'KitScreenScroll'
export const OptionRow = 'OptionRow'
export const ProgressRing = 'ProgressRing'
export const Row = 'Row'
export const SaveDiscardBar = 'SaveDiscardBar'
export const ScreenToolbar = 'ScreenToolbar'
export const SearchField = 'SearchField'
export const Section = 'Section'
export const SegmentedTabs = 'SegmentedTabs'
export const SelectRow = 'SelectRow'
export const SheetHeader = 'SheetHeader'
export const SheetModal = 'SheetModal'
export const ToggleRow = 'ToggleRow'
