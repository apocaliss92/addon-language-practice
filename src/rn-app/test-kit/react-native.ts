/** `react-native` for the specs: the host components are plain names the spec renderer keeps as nodes. */
import { host } from './viewer-kit.js'

export const View = 'View'
export const Text = 'Text'
export const Pressable = 'Pressable'
export const ScrollView = 'ScrollView'
export const TextInput = 'TextInput'
export const KeyboardAvoidingView = 'KeyboardAvoidingView'
export const Platform = { OS: 'web', select: <T>(choices: { readonly web?: T; readonly default?: T }): T | undefined => choices.web ?? choices.default }
export const AppState = { currentState: 'active', addEventListener: () => ({ remove: () => undefined }) }
export const useWindowDimensions = (): { readonly width: number; readonly height: number } => ({ width: 390, height: 844 })
export const Linking = {
  openURL: async (url: string): Promise<void> => {
    host.opened.push(url)
  },
}
