/** `react-native` for the specs: the host components are plain names the spec renderer keeps as nodes. */
import { host } from './viewer-kit.js'

export const View = 'View'
export const Text = 'Text'
export const Pressable = 'Pressable'
export const ScrollView = 'ScrollView'
export const TextInput = 'TextInput'
export const KeyboardAvoidingView = 'KeyboardAvoidingView'
export const Platform = { OS: 'web', select: <T>(choices: { readonly web?: T; readonly default?: T }): T | undefined => choices.web ?? choices.default }
const appStateListeners = new Set<(state: string) => void>()
export const AppState = {
  currentState: 'active',
  addEventListener: (_type: 'change', listener: (state: string) => void): { readonly remove: () => void } => {
    appStateListeners.add(listener)
    return { remove: () => void appStateListeners.delete(listener) }
  },
}
/** The app goes to the background, or comes back: what the platform tells every listener. */
export const emitAppState = (state: 'active' | 'background' | 'inactive'): void => {
  for (const listener of [...appStateListeners]) listener(state)
}
export const useWindowDimensions = (): { readonly width: number; readonly height: number } => ({ width: 390, height: 844 })
export const Linking = {
  openURL: async (url: string): Promise<void> => {
    host.opened.push(url)
  },
}
